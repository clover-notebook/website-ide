import { cppLanguage } from "@codemirror/lang-cpp";
import { Facet } from "@codemirror/state";
import { hoverTooltip, type EditorView } from "@codemirror/view";
import { highlightCode } from "@lezer/highlight";
import { languageOf } from "../language";
import type { Doc } from "../model";
import { plural, t } from "../i18n/translate";
import { codeHighlight } from "./codeColors";
import { askClang, parameterHints } from "./hints";
import { hoverInfo, nameAt, placeToAsk, type HoverInfo } from "./hoverInfo";
import "./hover.css";

type Scope = {
  file: Doc;
  files: Doc[];
  // The id of the file, or of the cell of a notebook.
  id: string;
  // The value of a variable while the debugger is stopped here.
  valueOf?: (name: string) => string | undefined;
};
export const hoverScope = Facet.define<() => Scope>();

function codeBlock(code: string) {
  const block = document.createElement("div");
  block.className = "code";
  highlightCode(
    code,
    cppLanguage.parser.parse(code),
    codeHighlight,
    (text, classes) => {
      const part = document.createElement("span");
      part.className = classes;
      part.textContent = text;
      block.append(part);
    },
    () => block.append("\n"),
  );
  return block;
}

function draw({ code, more, comment, file }: HoverInfo, value?: string) {
  const dom = document.createElement("div");
  dom.className = "cm-hover-info";
  const add = (tag: string, className: string, text: string) => {
    const element = document.createElement(tag);
    element.className = className;
    element.textContent = text;
    dom.append(element);
    return element;
  };
  for (const line of code) dom.append(codeBlock(line));
  if (more)
    add(
      "small",
      "",
      plural(
        more,
        "{count} more function with this name",
        "{count} more functions with this name",
      ),
    );
  if (value !== undefined)
    add("div", "value", value).dataset.label = t("Value now");
  // Comments are in the language of their author.
  if (comment) add("p", "", comment).dir = "auto";
  if (file) add("small", "", file).dir = "ltr";
  return dom;
}

async function find(view: EditorView, pos: number) {
  // Holding Ctrl shows the parameters there instead.
  if (view.state.field(parameterHints, false)?.tip) return null;
  const [scope] = view.state.facet(hoverScope);
  const [ask] = view.state.facet(askClang);
  if (!scope) return null;
  const { file, files, id, valueOf } = scope();
  const source = view.state.doc.toString();
  const cpp = languageOf(file, files) === "c++";
  const word = nameAt(source, pos, cpp);
  if (!word) return null;
  const { name, from, to } = word;
  const member = /(\.|->|::)\s*$/.test(
    source.slice(Math.max(0, from - 80), from),
  );
  const value = member ? undefined : valueOf?.(name);
  const answer = ask
    ? await ask(source, placeToAsk(source, from, cpp), "hover").catch(() => "")
    : "";
  const info = hoverInfo({ file, files, id, source, offset: from, answer });
  if (!info && value === undefined) return null;
  return {
    pos: from,
    end: to,
    above: true,
    create: () => ({
      dom: draw(info ?? { code: [name], more: 0, comment: "" }, value),
    }),
  };
}

/** What a name is, once the pointer rests on it. */
export const informationOnHover = hoverTooltip(find, {
  hoverTime: 350,
  hideOnChange: true,
});
