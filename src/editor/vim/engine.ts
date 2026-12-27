import { undoDepth } from "@codemirror/commands";
import {
  foldable,
  foldAll,
  foldEffect,
  foldedRanges,
  unfoldAll,
  unfoldEffect,
} from "@codemirror/language";
import { forEachDiagnostic } from "@codemirror/lint";
import { EditorState, Prec, type Line } from "@codemirror/state";
import { EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view";
import { CodeMirror, getCM, Vim, vim } from "@replit/codemirror-vim";
import { vimHost, type VimHost } from "./host";
import {
  command as currentCommand,
  depthAfterRedo,
  depthAfterUndo,
  undoByCommand,
} from "./undo";
import "./vim.css";

// The keys, modes and registers come from @replit/codemirror-vim. This file
// connects them to the app: files, tabs, jumps, folding and undo.

type Adapter = { cm6: EditorView };
const hostOf = (view: EditorView) => view.state.facet(vimHost)[0]?.();
const stateOf = (view: EditorView) => getCM(view)?.state.vim;

// ---- Commands after a colon

type Arguments = { args?: string[]; argString?: string };
function command(
  name: string,
  short: string,
  run: (host: VimHost, name: string, forced: boolean) => void,
) {
  Vim.defineEx(name, short, (cm: Adapter, { argString = "" }: Arguments) => {
    const host = hostOf(cm.cm6);
    const forced = argString.startsWith("!");
    if (host) run(host, argString.slice(forced ? 1 : 0).trim(), forced);
  });
}
const save = (host: VimHost, name: string) =>
  name ? host.saveAs() : host.save();
const close =
  (files: "this" | "all") => (host: VimHost, _: string, forced: boolean) => {
    host.close(files);
    if (forced) host.keepsChanges();
  };
const saveAndClose =
  (files: "this" | "all") => (host: VimHost, name: string) => {
    if (name) return host.saveAs();
    host.save();
    host.close(files);
  };
const edit = (host: VimHost, name: string, forced: boolean) => {
  if (name) host.openFile(name);
  else if (forced) host.keepsChanges();
};
const beside = (host: VimHost, name: string) =>
  name ? host.openFile(name, true) : host.toggleSides();
const next = (host: VimHost, number: string) =>
  host.goToTab(Number(number) || "next");
const previous = (host: VimHost) => host.goToTab("previous");

command("write", "w", save);
command("wall", "wa", save);
command("update", "up", save);
command("quit", "q", close("this"));
command("quitall", "quita", close("all"));
command("qall", "qa", close("all"));
command("close", "clo", close("this"));
command("bdelete", "bd", close("this"));
command("tabclose", "tabc", close("this"));
command("wq", "wq", saveAndClose("this"));
command("xit", "x", saveAndClose("this"));
command("exit", "exi", saveAndClose("this"));
command("wqall", "wqa", saveAndClose("all"));
command("xall", "xa", saveAndClose("all"));
command("edit", "e", edit);
command("find", "fin", edit);
command("buffer", "b", edit);
command("tabedit", "tabe", edit);
command("split", "sp", beside);
command("vsplit", "vs", beside);
command("only", "on", (host) => host.onlyThisSide());
command("tabnext", "tabn", next);
command("bnext", "bn", next);
command("tabprevious", "tabp", previous);
command("bprevious", "bp", previous);
command("make", "mak", (host) => host.run());
command("help", "h", (host) => host.help());

// ---- Keys

type KeyArguments = { repeat: number; repeatIsExplicit?: boolean };
function key(
  keys: string,
  run: (view: EditorView, args: KeyArguments) => void,
  context: "normal" | "visual" = "normal",
) {
  const name = "clover " + context + keys;
  Vim.defineAction(name, (cm: Adapter, args) => run(cm.cm6, args));
  Vim.mapCommand(keys, "action", name, {}, { context });
}

for (const keys of ["gd", "gD", "<C-]>"])
  key(keys, (view) => hostOf(view)?.definition());
key("gr", (view) => hostOf(view)?.references());
key("gf", (view) => {
  const name = pathAtCaret(view);
  if (name) hostOf(view)?.openFile(name);
});
key("gt", (view, { repeat, repeatIsExplicit }) =>
  hostOf(view)?.goToTab(repeatIsExplicit ? repeat : "next"),
);
key("gT", (view) => hostOf(view)?.goToTab("previous"));
key("ZZ", (view) => {
  const host = hostOf(view);
  if (host) saveAndClose("this")(host, "");
});
key("ZQ", (view) => {
  const host = hostOf(view);
  if (host) close("this")(host, "", true);
});
key("]d", (view) => goToProblem(view, 1));
key("[d", (view) => goToProblem(view, -1));

function pathAtCaret({ state }: EditorView) {
  const { head } = state.selection.main;
  const { text, from } = state.doc.lineAt(head);
  const included = /^\s*#\s*include\s*[<"]([^>"]+)[>"]/.exec(text)?.[1];
  if (included) return included;
  for (const match of text.matchAll(/[\w./+-]+/g))
    if (match.index + match[0].length > head - from)
      return match.index <= head - from ? match[0] : undefined;
}

function goToProblem(view: EditorView, step: 1 | -1) {
  const { head } = view.state.selection.main;
  const places: number[] = [];
  forEachDiagnostic(view.state, (_, from) => places.push(from));
  places.sort((a, b) => a - b);
  const to =
    step > 0
      ? (places.find((place) => place > head) ?? places[0])
      : (places.findLast((place) => place < head) ?? places.at(-1));
  if (to !== undefined)
    view.dispatch({ selection: { anchor: to }, scrollIntoView: true });
}

// ---- Jumps. Those inside a file and those between files are one list, the one
// that Clover's own Go back uses too.

const { jumpList } = Vim.getVimGlobalState_();
const addJump = jumpList.add;
jumpList.add = (cm, from, to) => {
  hostOf(cm.cm6)?.leave();
  // For '' and ``, which go back inside the file.
  addJump(cm, from, to);
};
key("<C-o>", (view) => hostOf(view)?.goAlong("back"));
key("<C-t>", (view) => hostOf(view)?.goAlong("back"));
key("<C-i>", (view) => hostOf(view)?.goAlong("forward"));
// The same key as Ctrl+I in a terminal. It must not indent in normal mode.
key("<Tab>", (view) => hostOf(view)?.goAlong("forward"));
key("<S-Tab>", () => {});
for (const context of ["normal", "visual"] as const) {
  // macOS deletes with this one.
  Vim.noremap("<C-h>", "h", context);
  // The two clipboards of Linux are one in a browser.
  Vim.noremap('"*', '"+', context);
}

// ---- Folding

const foldAt = (view: EditorView, { from, to }: Line) => {
  let found: { from: number; to: number } | undefined;
  foldedRanges(view.state).between(from, to, (from, to) => {
    found ??= { from, to };
  });
  return found;
};
function openFold(view: EditorView) {
  const fold = foldAt(
    view,
    view.state.doc.lineAt(view.state.selection.main.head),
  );
  if (fold) view.dispatch({ effects: unfoldEffect.of(fold) });
  return !!fold;
}
// The innermost part around the caret that can fold.
function closeFold(view: EditorView) {
  const { state } = view;
  const { head } = state.selection.main;
  const current = state.doc.lineAt(head);
  for (let { number } = current; number > 0; number--) {
    const line = state.doc.line(number);
    const range = foldable(state, line.from, line.to);
    if (!range || range.to < current.from || foldAt(view, line)) continue;
    const hidden = head > range.from;
    return view.dispatch({
      effects: foldEffect.of(range),
      selection: hidden
        ? { anchor: line.from + /^\s*/.exec(line.text)![0].length }
        : undefined,
    });
  }
}
key("za", (view) => openFold(view) || closeFold(view));
key("zc", closeFold);
key("zo", openFold);
key("zM", foldAll);
key("zR", unfoldAll);

// ---- Where the package does something else than Vim

const { Pos } = CodeMirror;

// `di{` and `ci{` keep the lines of the braces when those hold nothing else,
// which is how most blocks in C are written.
Vim.defineMotion("cloverInnerBlock", (cm, head, motion, vim) => {
  let at = head;
  let block: { start: typeof head; end: typeof head } | undefined;
  for (let i = 0; i < (motion.repeat || 1); i++) {
    const onBrace = cm.getLine(at.line)[at.ch] === "{" && !block ? 1 : 0;
    const from = new Pos(at.line, at.ch + onBrace);
    const config = { bracketRegex: /[{}]/ };
    const start = cm.scanForBracket(from, -1, undefined, config);
    const to = block ? new Pos(block.end.line, block.end.ch + 1) : from;
    const end = cm.scanForBracket(to, 1, undefined, config);
    if (!start || !end) return null;
    block = { start: start.pos, end: end.pos };
    at = block.start;
  }
  const { start, end } = block!;
  const isAlone =
    start.line < end.line &&
    !cm
      .getLine(start.line)
      .slice(start.ch + 1)
      .trim() &&
    !cm.getLine(end.line).slice(0, end.ch).trim();
  if (!isAlone) return [new Pos(start.line, start.ch + 1), end];
  if (end.line === start.line + 1) return null;
  motion.linewise = true;
  if (vim.visualMode) {
    vim.visualLine = true;
    vim.visualBlock = false;
  }
  return [new Pos(start.line + 1, 0), new Pos(end.line - 1, Infinity)];
});
for (const keys of ["i{", "i}", "iB"])
  for (const context of ["operatorPending", "visual"])
    Vim.mapCommand(keys, "motion", "cloverInnerBlock", {}, { context });

// `gc` leaves visual mode like every other command.
Vim.defineOperator("toggleComment", (cm, _, ranges) => {
  const { anchor, head } = ranges[0];
  const line = Math.min(anchor.line, head.line);
  cm.execCommand("toggleLineComment");
  return new Pos(line, /^\s*/.exec(cm.getLine(line))![0].length);
});

// ---- Undo

const undoOnce = CodeMirror.commands.undo;
CodeMirror.commands.undo = (cm) => {
  const { cm6: view } = cm as unknown as Adapter;
  const target = depthAfterUndo(view.state);
  for (let depth = undoDepth(view.state); depth > target;) {
    undoOnce(cm);
    const now = undoDepth(view.state);
    if (now === depth) break;
    depth = now;
  }
};
const redoOnce = CodeMirror.commands.redo;
CodeMirror.commands.redo = (cm) => {
  const { cm6: view } = cm as unknown as Adapter;
  const target = depthAfterRedo(view.state);
  for (let depth = undoDepth(view.state); depth < target;) {
    redoOnce(cm);
    const now = undoDepth(view.state);
    if (now === depth) break;
    depth = now;
  }
};
Vim.defineEx("undo", "u", (cm) => CodeMirror.commands.undo(cm as never));
Vim.defineEx("redo", "red", (cm) => CodeMirror.commands.redo(cm as never));

// ---- The editor

// Moves that Vim's own j and k can't do: over closed folds, and out of a cell.
function moveLine(event: KeyboardEvent, view: EditorView) {
  const step =
    event.key === "j" || event.key === "ArrowDown"
      ? 1
      : event.key === "k" || event.key === "ArrowUp"
        ? -1
        : 0;
  if (!step || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey)
    return false;
  const state = stateOf(view);
  if (!state || state.insertMode || state.visualMode) return false;
  const { keyBuffer, operator, prefixRepeat, motionRepeat } = state.inputState;
  if (
    keyBuffer.length ||
    operator ||
    prefixRepeat.length ||
    motionRepeat.length
  )
    return false;

  const { doc, selection } = view.state;
  const line = doc.lineAt(selection.main.head);
  let number = line.number + step;
  if (number < 1 || number > doc.lines) {
    const leaveCell = hostOf(view)?.leaveCell;
    leaveCell?.(step);
    return !!leaveCell;
  }
  // A closed fold hides the lines after the one that it starts in.
  let hidden: { from: number; to: number } | undefined;
  const { from } = doc.line(number);
  foldedRanges(view.state).between(from, from, (start, end) => {
    if (start < from && end >= from) hidden = { from: start, to: end };
  });
  if (!hidden) return false;
  number =
    step > 0
      ? doc.lineAt(hidden.to).number + 1
      : doc.lineAt(hidden.from).number;
  if (number <= doc.lines) {
    const target = doc.line(number);
    const column = selection.main.head - line.from;
    view.dispatch({
      selection: {
        anchor: Math.min(
          target.from + column,
          Math.max(target.from, target.to - 1),
        ),
      },
      scrollIntoView: true,
    });
  }
  return true;
}

const connection = ViewPlugin.fromClass(
  class {
    mode = "normal";
    view: EditorView;
    constructor(view: EditorView) {
      this.view = view;
      const cm = getCM(view)!;
      cm.on("vim-mode-change", (change: { mode: string; subMode?: string }) => {
        const part = { linewise: " line", blockwise: " block" }[
          change.subMode ?? ""
        ];
        this.mode = change.mode + (part ?? "");
        if (this.mode === "normal") this.setNew(true);
        this.report();
      });
      cm.on("inputEvent", (event: { type: string }) => {
        if (event.type === "handleKey" && !stateOf(view)?.insertMode)
          this.setNew(true);
      });
    }
    update(update: ViewUpdate) {
      if (update.docChanged) this.setNew(false);
      if (update.focusChanged) this.report();
      // Undo in the menu selects what came back, which would be visual mode.
      const isUndo = update.transactions.some(
        (tr) => tr.isUserEvent("undo") || tr.isUserEvent("redo"),
      );
      if (isUndo && !stateOf(this.view)?.insertMode)
        queueMicrotask(() => {
          const { main } = this.view.state.selection;
          if (!main.empty)
            this.view.dispatch({ selection: { anchor: main.from } });
        });
    }
    setNew(isNew: boolean) {
      this.view.state.field(currentCommand).isNew = isNew;
    }
    report() {
      if (this.view.hasFocus) hostOf(this.view)?.onMode(this.mode);
    }
  },
);

export const vimKeys = [
  Prec.highest(EditorView.domEventHandlers({ keydown: moveLine })),
  vim(),
  connection,
  undoByCommand,
  // For a block of lines, as Ctrl+V selects it.
  EditorState.allowMultipleSelections.of(true),
  EditorView.editorAttributes.of({ class: "vim-keys" }),
];
