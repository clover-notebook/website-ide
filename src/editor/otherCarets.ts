import {
  StateEffect,
  StateField,
  Transaction,
  type Range,
} from "@codemirror/state";
import {
  Decoration,
  EditorView,
  WidgetType,
  type DecorationSet,
} from "@codemirror/view";
import { lineChanges } from "./lineChanges";
import "./otherCarets.css";

// The cursors and selections of the people who write along.
export type Caret = {
  id: number;
  name: string;
  color: number;
  anchor: number;
  head: number;
};
const show = StateEffect.define<Caret[]>();

class CaretMark extends WidgetType {
  constructor(readonly caret: Caret) {
    super();
  }
  eq({ caret }: CaretMark) {
    const { id, name, color, head } = this.caret;
    return (
      caret.id === id &&
      caret.name === name &&
      caret.color === color &&
      // A new element shows the name again for a moment.
      caret.head === head
    );
  }
  toDOM() {
    const mark = document.createElement("span");
    mark.className = `other-caret person-${this.caret.color}`;
    mark.setAttribute("aria-hidden", "true");
    const label = mark.appendChild(document.createElement("b"));
    // Drawn by CSS, so that it never counts as a part of the code.
    label.dataset.name = this.caret.name;
    return mark;
  }
  ignoreEvent() {
    return true;
  }
}

function draw(carets: Caret[], length: number): DecorationSet {
  const marks: Range<Decoration>[] = [];
  for (const caret of carets) {
    const anchor = Math.min(length, caret.anchor);
    const head = Math.min(length, caret.head);
    if (anchor !== head)
      marks.push(
        Decoration.mark({
          class: `other-selection person-${caret.color}`,
        }).range(Math.min(anchor, head), Math.max(anchor, head)),
      );
    marks.push(
      Decoration.widget({
        widget: new CaretMark(caret),
        side: 1,
      }).range(head),
    );
  }
  return Decoration.set(marks, true);
}

export const otherCarets = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(marks, transaction) {
    let next = marks.map(transaction.changes);
    for (const effect of transaction.effects)
      if (effect.is(show)) next = draw(effect.value, transaction.newDoc.length);
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});

export const showCarets = (view: EditorView, carets: Caret[]) =>
  view.dispatch({ effects: show.of(carets) });

type Change = { from: number; to: number; insert: string };
/** Brings a text up to date without a step for the user's own Undo. */
export function receiveText(
  view: EditorView,
  text: string,
  changes?: Change[],
) {
  const before = view.state.doc.toString();
  if (before === text) return;
  view.dispatch({
    changes:
      changes && leadsTo(before, changes, text)
        ? changes
        : lineChanges(before, text),
    annotations: Transaction.addToHistory.of(false),
  });
}
function leadsTo(before: string, changes: Change[], after: string) {
  let result = "";
  let at = 0;
  for (const { from, to, insert } of changes) {
    if (to > before.length) return false;
    result += before.slice(at, from) + insert;
    at = to;
  }
  return result + before.slice(at) === after;
}
