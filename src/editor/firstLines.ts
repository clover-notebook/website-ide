// The first lines of the function, class and loops around the visible code stay at
// the top while it scrolls. A click goes to one.
import { syntaxTree } from "@codemirror/language";
import { Facet, type Text } from "@codemirror/state";
import { EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view";
import { blocksIn, depthOf, linesToKeep, type Block } from "./blocks";
import { colorSpans } from "./codeColors";
import "./firstLines.css";

// More would leave too little room for the code.
const most = 5;
// Longer lines are cut.
const longest = 400;
// Reading a longer text for every letter would make typing slow.
const long = 256 * 1024;
const pause = 200;

/** Called before a click moves the cursor, to remember where it was. */
export const beforeLeaving = Facet.define<() => void>();

function lineOfCode(view: EditorView, number: number) {
  const { state } = view;
  const { from, to } = state.doc.line(number);
  const end = Math.min(to, from + longest);
  const text = state.sliceDoc(from, end);
  const code = document.createElement("div");
  let at = 0;
  for (const span of colorSpans(state, from, end)) {
    if (span.from > at) code.append(text.slice(at, span.from));
    const word = document.createElement("span");
    word.textContent = text.slice(span.from, span.to);
    word.style.color = `var(--${span.color})`;
    if (span.color === "comment") word.style.fontStyle = "italic";
    code.append(word);
    at = span.to;
  }
  code.append(text.slice(at));
  return code;
}

class FirstLines {
  private view: EditorView;
  private element = document.createElement("div");
  private frame = 0;
  private timer = 0;
  private blocks: Block[] = [];
  private read: Text | undefined;
  // What the elements show now.
  private shown: { key: string; doc?: Text; tree?: unknown } = { key: "" };
  private scroller: HTMLElement | undefined;

  constructor(view: EditorView) {
    this.view = view;
    this.element.className = "cm-first-lines";
    // The outline offers the same to assistive technology.
    this.element.setAttribute("aria-hidden", "true");
    this.element.addEventListener("mousedown", this.press);
    this.refresh();
  }

  update(update: ViewUpdate) {
    if (
      update.docChanged ||
      update.geometryChanged ||
      update.viewportChanged ||
      syntaxTree(update.startState) !== syntaxTree(update.state)
    )
      this.refresh();
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    clearTimeout(this.timer);
    this.scroller?.removeEventListener("scroll", this.refresh);
    this.view.scrollDOM.removeEventListener("scroll", this.refresh);
    this.element.remove();
  }

  /** The room that they need above a place, so that it isn't behind them. */
  roomAbove(at: number) {
    const { state, defaultLineHeight } = this.view;
    const depth = depthOf(this.blocks, state.doc.lineAt(at).number);
    return Math.min(depth, most) * defaultLineHeight;
  }

  private refresh = () => {
    this.frame ||= requestAnimationFrame(() => {
      this.frame = 0;
      this.readBlocks();
      this.draw();
    });
  };

  // The editor isn't in the page yet when this is created.
  private attach() {
    const { dom, scrollDOM } = this.view;
    // A cell is as high as its code, and the notebook around it scrolls.
    const notebook = dom.closest<HTMLElement>(".notebook-scroll");
    if (notebook) dom.insertBefore(this.element, scrollDOM);
    // Inside, the mouse wheel works on them too.
    else scrollDOM.prepend(this.element);
    this.scroller = notebook ?? scrollDOM;
    this.scroller.addEventListener("scroll", this.refresh, { passive: true });
    // Sideways, a cell scrolls by itself.
    scrollDOM.addEventListener("scroll", this.refresh, { passive: true });
    return this.scroller;
  }

  private readBlocks() {
    const { doc } = this.view.state;
    if (doc === this.read) return;
    clearTimeout(this.timer);
    const read = () => {
      this.read = doc;
      this.blocks = blocksIn(doc.toString());
    };
    if (doc.length < long || !this.read) return read();
    this.timer = window.setTimeout(() => {
      read();
      this.refresh();
    }, pause);
  }

  private draw() {
    const { view, element, blocks } = this;
    // Most cells of a notebook are short, and all of them follow its scrolling.
    if (!blocks.length && !this.shown.key) return;
    const scroller = this.scroller ?? this.attach();
    const { doc } = view.state;
    const height = view.defaultLineHeight;
    const above = view.documentTop - scroller.getBoundingClientRect().top;
    const place = (line: number) =>
      view.lineBlockAt(doc.line(Math.min(line, doc.lines)).from);
    const kept =
      above < 0
        ? linesToKeep(
            blocks,
            {
              height,
              at: (y) =>
                y < above || y > above + view.contentHeight
                  ? undefined
                  : doc.lineAt(view.lineBlockAtHeight(y - above).from).number,
              top: (line) => above + place(line).top,
              bottom: (line) => above + place(line).bottom,
            },
            Math.min(most, Math.floor(scroller.clientHeight / height / 3)),
          ).filter(({ line }) => line <= doc.lines)
        : [];

    if (!kept.length) {
      if (this.shown.key) element.replaceChildren();
      this.shown = { key: "" };
      return;
    }
    const sizes = this.measure();
    const tree = syntaxTree(view.state);
    const key = kept.map(({ line }) => line).join();
    const { shown } = this;
    if (shown.key !== key || shown.doc !== doc || shown.tree !== tree) {
      this.shown = { key, doc, tree };
      element.replaceChildren(
        ...kept.map(({ line }) => {
          const row = document.createElement("div");
          row.className = "cm-first-line";
          row.dataset.line = String(line);
          const code = document.createElement("div");
          code.append(lineOfCode(view, line));
          const number = document.createElement("div");
          number.textContent = String(line);
          row.append(number, code);
          return row;
        }),
      );
    }
    kept.forEach(({ top }, i) => {
      const row = element.children[i] as HTMLElement;
      const [number, code] = row.children as unknown as HTMLElement[];
      Object.assign(row.style, {
        // Overlaps the next one, or the code shines through between both.
        height: height + (i < kept.length - 1 ? 1 : 0) + "px",
        width: sizes.width + "px",
        lineHeight: height + "px",
        transform: `translateY(${top}px)`,
        // One that is pushed out goes behind those above it.
        zIndex: String(most - i),
      });
      Object.assign(number.style, {
        width: sizes.numbers + "px",
        fontSize: sizes.numberSize,
      });
      code.style.left = sizes.code + "px";
      const text = code.firstElementChild as HTMLElement;
      text.style.tabSize = String(view.state.tabSize);
      text.style.transform = `translateX(${-view.scrollDOM.scrollLeft}px)`;
    });
  }

  private measure() {
    const { scrollDOM, contentDOM } = this.view;
    const { left } = scrollDOM.getBoundingClientRect();
    const map = scrollDOM.querySelector<HTMLElement>(":scope > .minimap");
    const number = scrollDOM.querySelector(
      ".cm-lineNumbers .cm-gutterElement:last-child",
    );
    const style = number && getComputedStyle(number);
    return {
      width: scrollDOM.clientWidth - (map?.offsetWidth ?? 0),
      code:
        contentDOM.getBoundingClientRect().left - left + scrollDOM.scrollLeft,
      // Up to where the numbers end.
      numbers: number
        ? number.getBoundingClientRect().right -
          left -
          parseFloat(style!.paddingRight)
        : 0,
      numberSize: style?.fontSize ?? "",
    };
  }

  private press = (event: MouseEvent) => {
    // Keep the focus in the code.
    event.preventDefault();
    const row = (event.target as Element).closest<HTMLElement>("[data-line]");
    if (event.button !== 0 || !row) return;
    const { view } = this;
    const { from, text } = view.state.doc.line(Number(row.dataset.line));
    const at = from + text.search(/\S|$/);
    // The editor scrolls to the letters, which have some room above them.
    const letters = row.querySelector("span")?.offsetHeight;
    const yMargin = letters ? (view.defaultLineHeight - letters) / 2 : 5;
    for (const leave of view.state.facet(beforeLeaving)) leave();
    view.dispatch({
      selection: { anchor: at },
      effects: EditorView.scrollIntoView(at, { y: "start", yMargin }),
    });
    view.focus();
  };
}

export const firstLines = ViewPlugin.fromClass(FirstLines, {
  provide: (plugin) =>
    // Without this, the cursor could move behind them.
    EditorView.scrollMargins.of((view) => ({
      top: view.plugin(plugin)?.roomAbove(view.state.selection.main.head) ?? 0,
    })),
});

/** The room that a place needs above it, for one without the cursor. */
export const roomAbove = (view: EditorView, at: number) =>
  view.plugin(firstLines)?.roomAbove(at) ?? 0;
