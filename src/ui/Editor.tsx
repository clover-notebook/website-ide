import { breakpointGutter, showBreakpoints } from "../editor/breakpoints";
import type { Mark } from "../workbench/useDebugger";
import { lineChanges } from "../editor/lineChanges";
import { coverageMarks, displayCoverage } from "../editor/coverage";
import type { CoverageLine } from "../runtime/coverage";
import { askClang, parameterHints } from "../editor/hints";
import { beforeLeaving, firstLines, roomAbove } from "../editor/firstLines";
import { inlineMessages } from "../editor/inline";
import { fixActions, fixHere } from "../editor/quickFixes";
import type { Fix } from "../fixes/fixes";
import { otherCarets } from "../editor/otherCarets";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Compartment,
  Facet,
  EditorSelection,
  EditorState,
  Prec,
  type Extension,
} from "@codemirror/state";
import {
  EditorView,
  Decoration,
  keymap,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
  drawSelection,
  highlightSpecialChars,
  rectangularSelection,
  crosshairCursor,
} from "@codemirror/view";
import {
  indentUnit,
  bracketMatching,
  indentOnInput,
  foldGutter,
  foldKeymap,
  syntaxHighlighting,
  syntaxTree,
} from "@codemirror/language";
import {
  history,
  historyField,
  defaultKeymap,
  historyKeymap,
} from "@codemirror/commands";
import { searchKeymap, highlightSelectionMatches } from "@codemirror/search";
import {
  autocompletion,
  completionKeymap,
  closeBrackets,
  closeBracketsKeymap,
  snippetCompletion,
  acceptCompletion,
  type CompletionContext,
  type Completion,
  type CompletionResult,
  closeCompletion,
  pickedCompletion,
} from "@codemirror/autocomplete";
import { setDiagnostics, type Diagnostic } from "@codemirror/lint";
import { cpp, cppLanguage } from "@codemirror/lang-cpp";
import { markdown } from "@codemirror/lang-markdown";
import { buildFileExtension } from "../editor/buildFiles";
import { codeHighlight } from "../editor/codeColors";
import { tabKey } from "../editor/tabKey";
import { lineAuthors } from "../editor/authors";
import type { Commit } from "../repositories/log";
import { showChanges, type ChangeCounts } from "../editor/changes";
import { commentMarks } from "../editor/commentMarks";
import { conflictActions } from "../editor/conflictActions";
import { clangOptions, cppOptions, type Suggest } from "../editor/completion";
import { groupClass, ownFirst, selectCompleteWord } from "../editor/ownFirst";
import { ownNames, withoutWord } from "../editor/ownNames";
import { hoverScope, informationOnHover } from "../editor/hover";
import { headerNames } from "../editor/headerNames";
import type { UserLibrary } from "../userLibraries/library";
import type { Problem } from "../notebook";
import type { Doc, Settings } from "../model";
import { resolveTheme } from "../theme";
import { cppYear } from "../cppHeaders";
import { cppWords, loadCppNames } from "../editor/cppWords";
import { isCodeFile, languageOf } from "../language";
import { standardWords, edition } from "../editor/standardWords";
import { whenNear } from "./nearView";
import { SleepingCode } from "./SleepingCode";
import { announceChanges, editorMinimap } from "./Minimap";
import { currentLanguage } from "../i18n/translate";
import { editorPhrases } from "../editor/phrases";
import { loadVim, vimHost, type VimHost } from "../editor/vim/host";

const snippets = [
  snippetCompletion("for (int ${i} = 0; ${i} < ${n}; ${i}++) {\n\t${}\n}", {
    label: "for",
    detail: "loop",
    type: "snippet",
  }),
  snippetCompletion("int main(void) {\n\t${}\n\treturn 0;\n}", {
    label: "main",
    detail: "entry point",
    type: "snippet",
  }),
  snippetCompletion('printf("${}\\n");', {
    label: "printf",
    detail: "print line",
    type: "snippet",
  }),
];
const cppSnippets = [
  snippets[0],
  snippetCompletion("for (const auto &${item} : ${items}) {\n\t${}\n}", {
    label: "for each",
    detail: "loop",
    type: "snippet",
  }),
  snippetCompletion("int main() {\n\t${}\n}", {
    label: "main",
    detail: "entry point",
    type: "snippet",
  }),
  snippetCompletion(
    "try {\n\t${}\n} catch (const std::exception &${error}) {\n\t${}\n}",
    {
      label: "try",
      detail: "catch",
      type: "snippet",
    },
  ),
];
const semanticSource = Facet.define<() => EditorProps>();
function withHeader(word: {
  label: string;
  type: string;
  include?: string;
}): Completion {
  const { include, label, type } = word;
  if (!include) return { label, type };
  return {
    label,
    type,
    detail: "+ " + include,
    apply(view, option, from, to) {
      const header = include + "\n";
      view.dispatch({
        changes: [
          { from: 0, insert: header },
          { from, to, insert: label },
        ],
        selection: { anchor: from + label.length + header.length },
        annotations: pickedCompletion.of(option),
        userEvent: "input.complete",
      });
    },
  };
}
function headerCompletions(
  context: CompletionContext,
  opened: { from: number; text: string },
) {
  const [getProps] = context.state.facet(semanticSource);
  const { settings, completionScope } = getProps();
  const { file, files, libraries } = completionScope;
  const cpp = languageOf(file, files) === "c++";
  const mark = opened.text.search(/[<"]/);
  const quoted = opened.text[mark] === '"';
  const close = quoted ? '"' : ">";
  const options = headerNames(
    file,
    files,
    quoted,
    cpp ? cppYear(settings.cppStandard) : edition(settings.standard),
    libraries,
    cpp,
  ).map(({ name, detail, likely }): Completion => ({
    label: name,
    detail,
    type: "text",
    boost: likely ? 5 : 0,
    apply(view, option, from, to) {
      const closed = view.state.sliceDoc(to, to + 1) === close;
      view.dispatch({
        changes: { from, to, insert: closed ? name : name + close },
        selection: { anchor: from + name.length + 1 },
        annotations: pickedCompletion.of(option),
        userEvent: "input.complete",
      });
    },
  }));
  return { from: opened.from + mark + 1, options, validFor: /^[^<>"\n]*$/ };
}
async function cppCompletions(
  context: CompletionContext,
): Promise<CompletionResult | null> {
  const [getProps] = context.state.facet(semanticSource);
  const { complete, settings, identity, completionScope } = getProps();
  const { file, files } = completionScope;
  const before = context.matchBefore(/\w*$/)!;
  const { from } = before;
  const member = context.matchBefore(/(?:\.|->)\s*\w*$/);
  const scope =
    context.matchBefore(/(?:\w+::)+\w*$/)?.text.replace(/\w*$/, "") ?? "";
  if (!member && !scope && !context.explicit && before.text.length < 2)
    return null;
  const source = context.state.doc.toString();
  const options: Completion[] = [];
  await loadCppNames().catch(() => {});
  if (member || scope || context.explicit) {
    const place = member ? "member" : scope ? "scope" : "anywhere";
    const output = await complete(source, from);
    if (
      context.aborted ||
      getProps().settings.cppStandard !== settings.cppStandard
    )
      return null;
    options.push(...cppOptions(output, place));
  }
  if (!member) {
    const known = new Set(options.map((option) => option.label));
    const words = cppWords(
      settings.cppStandard,
      file,
      files,
      identity,
      source,
      from,
      scope,
    );
    for (const word of words)
      if (!known.has(word.label)) options.push(withHeader(word));
    if (!scope)
      options.push(
        ...cppSnippets.filter(
          ({ label }) =>
            (label !== "for each" || cppYear(settings.cppStandard) >= 2011) &&
            (label !== "main" || !file.cells),
        ),
      );
  }
  if (!options.length) return null;
  // After "." or "::", everything comes from one place.
  if (member || scope) return { from, options, validFor: /^\w*$/ };
  const written = withoutWord(source, from);
  const own = ownNames(file, files, identity, written);
  return ownFirst(from, options, own, before.text);
}
async function completions(context: CompletionContext) {
  const [getProps] = context.state.facet(semanticSource);
  const {
    complete,
    settings,
    identity,
    completionScope: { file, files },
  } = getProps();
  const member = context.matchBefore(/(?:\.|->)\s*[a-zA-Z_0-9]*$/);
  const node = syntaxTree(context.state).resolveInner(context.pos, -1);
  const include = context.matchBefore(/^\s*#\s*include\s*[<"][^<>"]*$/);
  if (include && !node.name.endsWith("Comment"))
    return headerCompletions(context, include);
  if (
    [
      "LineComment",
      "BlockComment",
      "String",
      "Char",
      "SystemLibString",
      "Number",
    ].includes(node.name)
  )
    return null;
  if (languageOf(file, files) === "c++") return cppCompletions(context);
  const before = context.matchBefore(/\w*$/);
  if (!before || (!member && !context.explicit && before.text.length < 2))
    return null;
  const { from } = before;
  const source = context.state.doc.toString();
  const options: Completion[] = [];
  if (member || context.explicit) {
    const output = await complete(source, from);
    if (context.aborted || getProps().settings.standard !== settings.standard)
      return null;
    options.push(...clangOptions(output, !!member));
    if (member)
      return options.length ? { from, options, validFor: /^\w*$/ } : null;
  }
  const semantic = new Set(options.map((o) => o.label));
  const written = withoutWord(source, from);
  const words = standardWords(
    settings.standard,
    file,
    files,
    identity,
    written,
  );
  for (const word of words)
    if (!semantic.has(word.label)) options.push(withHeader(word));
  for (const snippet of snippets) {
    if (snippet.label === "for" && edition(settings.standard) < 1999) continue;
    if (
      snippet.label === "printf" &&
      words.some((w) => w.label === "printf" && w.include)
    )
      continue;
    options.push(snippet);
  }
  const own = ownNames(file, files, identity, written);
  return ownFirst(from, options, own, before.text);
}
function configure({ settings: s, mini, md, name }: EditorProps) {
  return [
    editorPhrases(),
    EditorState.tabSize.of(s.indent),
    indentUnit.of(" ".repeat(s.indent)),
    EditorView.theme({}, { dark: resolveTheme(s).scheme === "dark" }),
    s.inlineErrors ? inlineMessages : [],
    s.hoverInfo ? informationOnHover : [],
    s.wrap ? EditorView.lineWrapping : [],
    s.minimap && !mini ? editorMinimap : [],
    s.stickyLines && !md && isCodeFile(name) ? firstLines : [],
    // Here, because it only places the cursor again for a new configuration.
    // Characters of another font can have another width.
    drawSelection(),
    autocompletion({
      activateOnTyping: s.autoComplete,
      activateOnTypingDelay: 170,
      // Once suggestions appear, an immediate Tab should accept, never indent.
      interactionDelay: 0,
      icons: true,
      defaultKeymap: false,
      tooltipClass: () => "clover-suggest",
      optionClass: groupClass,
    }),
    selectCompleteWord,
  ];
}
export function jump(v: EditorView, line: number, col = 1, len = 0) {
  const row = v.state.doc.line(Math.min(v.state.doc.lines, Math.max(1, line)));
  const from = Math.min(row.to, row.from + Math.max(0, col - 1));
  // A selection would turn on Vim's visual mode.
  const usesVim = !!v.state.facet(vimHost)[0]?.();
  const to = usesVim ? from : Math.min(row.to, from + len);
  v.dispatch({
    selection: EditorSelection.single(from, to),
    effects: EditorView.scrollIntoView(from, { y: "center" }),
  });
  v.focus();
}
// Retain undo, selection and scroll when switching tabs without keeping
// mounted editors for every workspace file. Never persist undo history.
const fields = { history: historyField };
const recent = new Map<
  string,
  { state: ReturnType<EditorState["toJSON"]>; top: number; left: number }
>();
export type EditorProps = {
  complete: Suggest;
  completionScope: { file: Doc; files: Doc[]; libraries: UserLibrary[] };
  identity: string;
  text: string;
  // The text as it is now, which can be newer than `text` while others write.
  latest: () => string | undefined;
  // Whether only others can write here.
  readOnly?: boolean;
  name: string;
  mini?: boolean;
  coverage?: CoverageLine[];
  playbackLine?: number;
  // The value of a variable while the debugger is stopped in this file.
  valueOf?: (name: string) => string | undefined;
  // Where the debugger stops. Missing where it can't.
  breakpoints?: Mark[];
  onBreakpoint?: (line: number) => void;
  onMoveBreakpoints?: (marks: Mark[]) => void;
  onBreakpointMenu?: (line: number, x: number, y: number) => void;
  // An earlier version, to mark what changed since. Undefined marks nothing,
  // and null is for a file that is new as a whole.
  before?: string | null;
  onChangeCounts?: (counts: ChangeCounts) => void;
  // Who last changed each line of the text in the last commit.
  authors?: { committed: string; authors: Commit[] };
  // Shows a commit that the user chose there.
  onCommit?: (sha: string) => void;
  md?: boolean;
  settings: Settings;
  problems: Problem[];
  // Before a click moves the cursor to a line at the top.
  onLeave: () => void;
  onDefinition: (offset: number) => void;
  onReferences: (offset: number) => void;
  onFix: (fix: Fix) => void;
  onCodeMenu: (view: EditorView, offset: number, x: number, y: number) => void;
  onChange: (s: string) => void;
  onRun: (advance: boolean) => void;
  // The editor of a notebook cell is created when the cell comes near the
  // visible part, or by calling `wake`.
  onSleep: (wake: () => void) => void;
  onReady: (v: EditorView | null) => void;
  onFocus: (v: EditorView) => void;
  onPosition: (line: number, col: number) => void;
  // Only while the user edits with the keys of Vim.
  vim?: VimHost;
  onVimFailed: () => void;
};
export function Editor(p: EditorProps) {
  const root = useRef<HTMLDivElement>(null),
    view = useRef<EditorView | null>(null),
    props = useRef(p);
  const playback = useRef(new Compartment());
  const conf = useRef(new Compartment());
  const changes = useRef(new Compartment());
  const authors = useRef(new Compartment());
  const vimKeys = useRef(new Compartment());
  const locked = useRef(new Compartment());
  const sleeping = useRef<SleepingCode>(null);
  // Changes when the editor is created, so that everything below reaches it.
  const [created, setCreated] = useState(0);
  props.current = p;
  useLayoutEffect(() => {
    function keyboardMenu(view: EditorView) {
      const offset = view.state.selection.main.head;
      const coords =
        view.coordsAtPos(offset) ?? view.dom.getBoundingClientRect();
      props.current.onCodeMenu(view, offset, coords.left, coords.bottom);
      return true;
    }
    const parts = [
      // First, because in normal mode no other key may do anything.
      vimKeys.current.of([]),
      vimHost.of(() => props.current.vim),
      semanticSource.of(() => props.current),
      hoverScope.of(() => ({
        ...props.current.completionScope,
        id: props.current.identity,
        valueOf: props.current.valueOf,
      })),
      beforeLeaving.of(() => props.current.onLeave()),
      askClang.of((...query) => props.current.complete(...query)),
      authors.current.of([]),
      p.breakpoints
        ? breakpointGutter({
            toggle: (line) => props.current.onBreakpoint?.(line),
            move: (marks) => props.current.onMoveBreakpoints?.(marks),
            menu: (line, x, y) => props.current.onBreakpointMenu?.(line, x, y),
          })
        : [],
      lineNumbers(),
      coverageMarks,
      conflictActions,
      otherCarets,
      locked.current.of([]),
      highlightSpecialChars(),
      history(),
      rectangularSelection(),
      crosshairCursor(),
      p.mini
        ? announceChanges
        : [foldGutter(), highlightActiveLineGutter(), highlightActiveLine()],
      p.md
        ? markdown()
        : isCodeFile(p.name)
          ? [
              cpp(),
              parameterHints,
              EditorView.domEventHandlers({
                contextmenu(event, view) {
                  if (event.shiftKey) return false;
                  if (!event.clientX && !event.clientY)
                    return keyboardMenu(view);
                  const x = event.clientX,
                    y = event.clientY;
                  const offset = view.posAtCoords({ x, y }, false);
                  const selection = view.state.selection.main;
                  view.focus();
                  if (
                    selection.empty ||
                    offset < selection.from ||
                    offset > selection.to
                  )
                    view.dispatch({ selection: { anchor: offset } });
                  props.current.onCodeMenu(view, offset, x, y);
                  return true;
                },
                mousedown(event, view) {
                  if (event.button === 2 && !event.shiftKey) return true;
                  if (
                    event.button !== 0 ||
                    !(event.ctrlKey || event.metaKey) ||
                    event.altKey ||
                    event.shiftKey
                  )
                    return false;
                  const offset = view.posAtCoords({
                    x: event.clientX,
                    y: event.clientY,
                  });
                  if (offset === null || !view.state.wordAt(offset))
                    return false;
                  event.preventDefault();
                  props.current.onDefinition(offset);
                  return true;
                },
              }),
              Prec.highest(
                keymap.of([
                  { key: "Shift-F10", run: keyboardMenu },
                  { key: "ContextMenu", run: keyboardMenu },
                  { key: "Mod-.", run: fixHere },
                  {
                    key: "Shift-F12",
                    run: (view) => {
                      props.current.onReferences(
                        view.state.selection.main.head,
                      );
                      return true;
                    },
                  },
                  {
                    key: "F12",
                    run: (view) => {
                      props.current.onDefinition(
                        view.state.selection.main.head,
                      );
                      return true;
                    },
                  },
                ]),
              ),
              cppLanguage.data.of({ autocomplete: completions }),
              commentMarks,
            ]
          : buildFileExtension(p.name),
      syntaxHighlighting(codeHighlight),
      bracketMatching(),
      indentOnInput(),
      closeBrackets(),
      highlightSelectionMatches(),
      EditorView.contentAttributes.of({
        "aria-label": p.name,
        spellcheck: "false",
        autocorrect: "off",
        autocapitalize: "off",
      }),
      playback.current.of([]),
      changes.current.of([]),
      Prec.highest(
        keymap.of([
          {
            key: "Mod-Enter",
            run: () => {
              props.current.onRun(false);
              return true;
            },
          },
          {
            key: "Shift-Enter",
            run: () => {
              props.current.onRun(true);
              return true;
            },
          },
          { key: "Tab", run: acceptCompletion },
          ...completionKeymap,
          ...closeBracketsKeymap,
        ]),
      ),
      keymap.of([
        tabKey,
        ...defaultKeymap,
        ...historyKeymap,
        ...searchKeymap,
        ...foldKeymap,
      ]),
      EditorView.updateListener.of((u) => {
        if (u.docChanged) props.current.onChange(u.state.doc.toString());
        if (
          u.view.hasFocus &&
          (u.focusChanged || u.docChanged || u.selectionSet)
        ) {
          if (u.focusChanged) props.current.onFocus(u.view);
          const pos = u.state.selection.main.head,
            line = u.state.doc.lineAt(pos);
          props.current.onPosition(line.number, pos - line.from + 1);
        }
      }),
    ];
    let stopWaiting: (() => void) | undefined;
    function create() {
      if (view.current) return;
      stopWaiting?.();
      sleeping.current?.remove();
      sleeping.current = null;
      const { onReady, latest } = props.current;
      const text = latest() ?? props.current.text;
      const extensions = [...parts, conf.current.of(configure(props.current))];
      const saved = recent.get(p.identity);
      const restore = saved?.state.doc === text;
      const state =
        restore && saved
          ? EditorState.fromJSON(saved.state, { extensions }, fields)
          : EditorState.create({ doc: text, extensions });
      const v = new EditorView({ parent: root.current!, state });
      if (restore && saved) {
        v.scrollDOM.scrollTop = saved.top;
        v.scrollDOM.scrollLeft = saved.left;
      }
      view.current = v;
      onReady(v);
      setCreated((n) => n + 1);
    }
    const notebook = p.mini && root.current!.closest(".notebook-scroll");
    if (notebook) {
      sleeping.current = new SleepingCode(root.current!, p.text, p.settings);
      stopWaiting = whenNear(root.current!, notebook, create);
      p.onSleep(create);
    } else create();
    return () => {
      stopWaiting?.();
      sleeping.current?.remove();
      sleeping.current = null;
      p.onReady(null);
      const v = view.current;
      if (!v) return;
      recent.delete(p.identity);
      if (v.state.doc.length <= 512000)
        recent.set(p.identity, {
          state: v.state.toJSON(fields),
          top: v.scrollDOM.scrollTop,
          left: v.scrollDOM.scrollLeft,
        });
      if (recent.size > 30) recent.delete(recent.keys().next().value!);
      v.destroy();
      view.current = null;
    };
  }, [p.identity, p.mini, p.md, p.name]);
  useEffect(() => {
    const v = view.current;
    if (!v) return sleeping.current?.update(p.text, p.settings);
    const current = v.state.doc.toString();
    const text = props.current.latest() ?? p.text;
    if (current !== text) v.dispatch({ changes: lineChanges(current, text) });
  }, [p.text]);
  useEffect(() => {
    view.current?.dispatch({
      effects: locked.current.reconfigure(
        EditorState.readOnly.of(!!p.readOnly),
      ),
    });
  }, [p.readOnly, p.identity, p.name, created]);
  useEffect(() => {
    if (view.current) closeCompletion(view.current);
  }, [p.settings.standard, p.settings.cppStandard]);
  // A font can arrive after the editor has measured its text in another one.
  useEffect(() => {
    const measureAgain = () => {
      view.current?.dispatch({
        effects: conf.current.reconfigure(configure(props.current)),
      });
    };
    document.fonts.addEventListener("loadingdone", measureAgain);
    return () =>
      document.fonts.removeEventListener("loadingdone", measureAgain);
  }, []);
  useEffect(() => {
    if (!view.current) return sleeping.current?.update(p.text, p.settings);
    view.current.dispatch({
      effects: conf.current.reconfigure(configure(p)),
    });
  }, [p.settings, p.mini, currentLanguage()]);
  // A layout effect, so that Vim has the first key too once it was downloaded.
  const usesVim = !!p.vim;
  useLayoutEffect(() => {
    const v = view.current;
    if (!v || !usesVim) return;
    let stopped = false;
    const turnOn = (keys: Extension) => {
      if (!stopped) v.dispatch({ effects: vimKeys.current.reconfigure(keys) });
    };
    const loaded = loadVim();
    if (loaded instanceof Promise)
      loaded.then(turnOn, () => {
        if (!stopped) props.current.onVimFailed();
      });
    else turnOn(loaded);
    return () => {
      stopped = true;
      if (view.current === v)
        v.dispatch({ effects: vimKeys.current.reconfigure([]) });
    };
  }, [usesVim, p.identity, p.name, created]);
  useEffect(() => {
    view.current?.dispatch({ effects: displayCoverage.of(p.coverage ?? []) });
  }, [p.coverage, p.identity, p.name, created]);
  useEffect(() => {
    if (view.current && p.breakpoints)
      showBreakpoints(view.current, p.breakpoints);
  }, [p.breakpoints, p.identity, p.name, created]);
  useEffect(() => {
    const v = view.current;
    if (!v || p.before === undefined) return;
    const marks = showChanges(p.before, (counts) =>
      props.current.onChangeCounts?.(counts),
    );
    v.dispatch({ effects: changes.current.reconfigure(marks) });
    return () => {
      if (view.current === v)
        v.dispatch({ effects: changes.current.reconfigure([]) });
    };
  }, [p.before, p.identity, p.name, created]);
  useEffect(() => {
    const v = view.current;
    if (!v || !p.authors) return;
    const marks = lineAuthors(p.authors, (sha) =>
      props.current.onCommit?.(sha),
    );
    v.dispatch({ effects: authors.current.reconfigure(marks) });
    return () => {
      if (view.current === v)
        v.dispatch({ effects: authors.current.reconfigure([]) });
    };
  }, [p.authors, p.identity, p.name, created]);
  useEffect(() => {
    const v = view.current;
    const line = p.playbackLine;
    if (!v || !line || line > v.state.doc.lines) return;
    const pos = v.state.doc.line(line).from;
    const mark = Decoration.line({ class: "cm-playback" }).range(pos);
    v.dispatch({
      effects: [
        playback.current.reconfigure(
          EditorView.decorations.of(Decoration.set([mark])),
        ),
        EditorView.scrollIntoView(pos, {
          y: "nearest",
          yMargin: 5 + roomAbove(v, pos),
        }),
      ],
    });
    return () => {
      if (view.current === v)
        v.dispatch({ effects: playback.current.reconfigure([]) });
    };
  }, [p.playbackLine, p.identity, p.name, created]);
  useEffect(() => {
    const v = view.current;
    if (!v) return;
    const marks: Diagnostic[] = p.problems
      .filter(
        (d) =>
          !p.md &&
          d.file === p.name &&
          d.line <= v.state.doc.lines &&
          d.line >= 1,
      )
      .map((d) => {
        const row = v.state.doc.line(d.line),
          from = Math.min(row.to, row.from + Math.max(0, d.col - 1));
        return {
          from,
          to: Math.min(
            row.to,
            from + ((v.state.wordAt(from)?.to ?? from) - from || 1),
          ),
          severity: d.severity === "note" ? "info" : d.severity,
          message: d.hint ? d.hint + "\n" + d.message : d.message,
          actions: fixActions(d, (fix) => props.current.onFix(fix)),
        };
      });
    v.dispatch(setDiagnostics(v.state, marks));
  }, [p.problems, p.name, p.identity, p.md, p.settings.inlineErrors, created]);
  return <div ref={root} className={p.mini ? "editor mini" : "editor full"} />;
}
