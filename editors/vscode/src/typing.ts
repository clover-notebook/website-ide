import { cppLanguage } from "@codemirror/lang-cpp";
import * as vscode from "vscode";
import { cppYear } from "../../../src/cppHeaders";
import {
  clangOptions,
  completionSource,
  cppOptions,
  type Suggest,
} from "../../../src/editor/completion";
import { cppWords, loadCppNames } from "../../../src/editor/cppWords";
import { headerNames } from "../../../src/editor/headerNames";
import { hoverInfo, nameAt, placeToAsk } from "../../../src/editor/hoverInfo";
import {
  argumentsAt,
  readOverloads,
  withDefaults,
} from "../../../src/editor/overloads";
import { edition, standardWords } from "../../../src/editor/standardWords";
import type { BuiltInEngine } from "./builtInEngine";
import { describe, languageId } from "./format";
import type { Runner } from "./runner";
import { settingsFor } from "./settings";

const { CompletionItemKind: Kind } = vscode;
const kinds: Record<string, vscode.CompletionItemKind> = {
  namespace: Kind.Module,
  method: Kind.Method,
  function: Kind.Function,
  property: Kind.Field,
  variable: Kind.Variable,
  type: Kind.Class,
  constant: Kind.Constant,
  keyword: Kind.Keyword,
};

type Option = {
  label: string;
  type: string;
  detail?: string;
  info?: string;
  // A line that has to come first.
  include?: string;
};

/**
 * Suggestions, information on hover and parameters in the cells. The built-in
 * Clang answers for every compiler, because only it says what fits at a place.
 */
export class Typing
  implements
    vscode.CompletionItemProvider,
    vscode.HoverProvider,
    vscode.SignatureHelpProvider
{
  constructor(
    private readonly clang: BuiltInEngine,
    private readonly runner: Runner,
  ) {}

  register() {
    this.prepare();
    const { languages } = vscode;
    const cells = [
      { notebookType: "clover-c" },
      { notebookType: "clover-cpp" },
    ];
    return vscode.Disposable.from(
      languages.registerCompletionItemProvider(
        cells,
        this,
        ...[".", ">", ":", "<", '"', "/"],
      ),
      languages.registerHoverProvider(cells, this),
      languages.registerSignatureHelpProvider(cells, this, "(", ",", "{"),
      vscode.window.onDidChangeVisibleNotebookEditors(this.prepare),
    );
  }

  /** Loads Clang and reads the headers of a notebook before the first letter,
   * which would wait for them otherwise. Nothing of the notebook runs. */
  prepare = () => {
    for (const { notebook } of vscode.window.visibleNotebookEditors) {
      const { notebookType, uri } = notebook;
      const key = uri.toString();
      if (!/^clover-c(pp)?$/.test(notebookType) || this.prepared.has(key))
        continue;
      this.prepared.add(key);
      const last = notebook
        .getCells()
        .findLast((cell) => cell.kind === vscode.NotebookCellKind.Code);
      if (!last) continue;
      const start = new vscode.Position(0, 0);
      void this.at(last.document, start).then((place) =>
        place?.ask(place.source, 0),
      );
    }
  };
  private readonly prepared = new Set<string>();

  private async at(document: vscode.TextDocument, position: vscode.Position) {
    const notebook = vscode.workspace.notebookDocuments.find((notebook) =>
      notebook.getCells().some((cell) => cell.document === document),
    );
    if (!notebook) return;
    const on = vscode.workspace
      .getConfiguration("cloverNotebook", notebook.uri)
      .get("suggestions", true);
    if (!on) return;
    const index = notebook
      .getCells()
      .findIndex((cell) => cell.document === document);
    const { project, name, doc, language } = describe(notebook);
    const settings = settingsFor(notebook.uri);
    const { id, source } = doc.cells![index];
    const offset = document
      .getText(new vscode.Range(new vscode.Position(0, 0), position))
      .replaceAll("\r\n", "\n").length;
    const files = await project.readHeaders();
    const steps = this.runner.steps(notebook);
    const ask: Suggest = async (source, offset, kind = "names") => {
      try {
        const { code, ...place } = completionSource(
          doc,
          index,
          source,
          offset,
          steps,
        );
        const job = { name, language, code, project, settings };
        return (await this.clang.complete(job, { ...place, kind })) ?? "";
      } catch {
        // A build says what is wrong, for example with a build file.
        return "";
      }
    };
    const cpp = language === "c++";
    return { doc, id, source, offset, files, settings, cpp, ask };
  }

  async provideCompletionItems(
    document: vscode.TextDocument,
    position: vscode.Position,
    token: vscode.CancellationToken,
    context: vscode.CompletionContext,
  ) {
    const line = document.lineAt(position).text.slice(0, position.character);
    const include = /^\s*#\s*include\s*([<"])([^<>"]*)$/.exec(line);
    const { triggerCharacter: typed } = context;
    if (typed && !include && !/(\.|->|::)$/.test(line)) return;
    const place = await this.at(document, position);
    if (!place || token.isCancellationRequested) return;
    const { doc, id, source, offset, files, settings, cpp, ask } = place;
    if (include) return this.headers(place, include, position);
    // Texts, numbers and comments have nothing to suggest.
    const node = cppLanguage.parser.parse(source).resolveInner(offset, -1);
    if (/Comment$|^(String|RawString|Char|Number)/.test(node.name)) return;

    const word = /\w*$/.exec(line)![0];
    const from = offset - word.length;
    const before = source.slice(Math.max(0, from - 200), from);
    const member = /(\.|->)\s*$/.test(before);
    const scope = (cpp && /(?:\w+::)+$/.exec(before)?.[0]) || "";
    const output = await ask(source, from);
    if (token.isCancellationRequested) return;
    let options: Option[] = cpp
      ? cppOptions(output, member ? "member" : scope ? "scope" : "anywhere")
      : clangOptions(output, member);
    if (!member) {
      if (cpp) await loadCppNames();
      const words = cpp
        ? cppWords(settings.cppStandard, doc, files, id, source, from, scope)
        : standardWords(settings.standard, doc, files, id, source);
      // The headers of Clang's library bring others with them that those of
      // another compiler don't, so a name comes with its own header.
      if (scope) {
        const elsewhere = new Set(
          words.filter(({ include }) => include).map(({ label }) => label),
        );
        options = options.filter(({ label }) => !elsewhere.has(label));
      }
      const known = new Set(options.map(({ label }) => label));
      options.push(...words.filter(({ label }) => !known.has(label)));
    }
    const range = new vscode.Range(
      position.translate(0, -word.length),
      position,
    );
    return options.map((option, i) => {
      const { label, type, detail, info, include } = option;
      const item = new vscode.CompletionItem(
        { label, description: include?.replace("#include ", "") },
        kinds[type] ?? Kind.Text,
      );
      // A name can have "::" in it, which is no part of a word for VS Code.
      item.range = range;
      item.detail = include ? `Adds ${include}` : detail;
      if (info)
        item.documentation = new vscode.MarkdownString().appendCodeblock(
          info,
          languageId(cpp ? "c++" : "c"),
        );
      if (include)
        item.additionalTextEdits = [
          vscode.TextEdit.insert(new vscode.Position(0, 0), include + "\n"),
        ];
      // What Clang knows here comes before what could be anywhere.
      item.sortText = (include ? "2" : type === "keyword" ? "1" : "0") + label;
      item.preselect = i === 0 && member;
      return item;
    });
  }

  private headers(
    {
      doc,
      files,
      settings,
      cpp,
    }: NonNullable<Awaited<ReturnType<Typing["at"]>>>,
    [, mark, written]: RegExpExecArray,
    position: vscode.Position,
  ) {
    const quoted = mark === '"';
    const year = cpp
      ? cppYear(settings.cppStandard)
      : edition(settings.standard);
    const range = new vscode.Range(
      position.translate(0, -written.length),
      position,
    );
    return headerNames(doc, files, quoted, year, [], cpp).map(
      ({ name, detail, likely }) => {
        const item = new vscode.CompletionItem(
          { label: name, description: detail },
          Kind.File,
        );
        item.range = range;
        item.sortText = (likely ? "0" : "1") + name;
        return item;
      },
    );
  }

  async provideHover(
    document: vscode.TextDocument,
    position: vscode.Position,
    token: vscode.CancellationToken,
  ) {
    const place = await this.at(document, position);
    if (!place) return;
    const { doc, id, source, offset, files, cpp, ask } = place;
    const word = nameAt(source, offset, cpp);
    if (!word || token.isCancellationRequested) return;
    const { from } = word;
    const answer = await ask(source, placeToAsk(source, from, cpp), "hover");
    const info = hoverInfo({
      file: doc,
      files,
      id,
      source,
      offset: from,
      answer,
    });
    if (!info) return;
    const { code, more, comment, file } = info;
    const text = new vscode.MarkdownString().appendCodeblock(
      code.join("\n"),
      languageId(cpp ? "c++" : "c"),
    );
    if (more) text.appendText(`and ${more} more\n\n`);
    if (comment) text.appendText(comment + "\n\n");
    if (file) text.appendText(file);
    return new vscode.Hover(text, document.getWordRangeAtPosition(position));
  }

  async provideSignatureHelp(
    document: vscode.TextDocument,
    position: vscode.Position,
    token: vscode.CancellationToken,
  ) {
    const place = await this.at(document, position);
    if (!place || token.isCancellationRequested) return;
    const { source, offset, ask } = place;
    const tree = cppLanguage.parser.parse(source);
    const call = argumentsAt(tree, source, offset);
    if (!call) return;
    const { starts, active, owner, name } = call;
    const known = readOverloads(
      await ask(source, starts[Math.max(0, active)], "parameters"),
    );
    if (!known.length || token.isCancellationRequested) return;
    const names = owner ? await ask(source, name, "parameters") : "";
    const help = new vscode.SignatureHelp();
    help.signatures = withDefaults(known, names, owner).map(
      ({ name, result, parameters }) => {
        const label = `${result ? result + " " : ""}${name}(`;
        let at = label.length;
        const texts = parameters.map(([display]) => display);
        const signature = new vscode.SignatureInformation(
          label + texts.join(", ") + ")",
        );
        signature.parameters = texts.map((text) => {
          const from = at;
          at += text.length + 2;
          return new vscode.ParameterInformation([from, from + text.length]);
        });
        const isPack = texts.at(-1)?.includes("...");
        signature.activeParameter = isPack
          ? Math.min(active, texts.length - 1)
          : active;
        return signature;
      },
    );
    help.activeSignature = 0;
    help.activeParameter = Math.max(0, active);
    return help;
  }
}
