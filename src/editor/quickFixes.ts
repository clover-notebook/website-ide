import { forEachDiagnostic, type Action } from "@codemirror/lint";
import type { EditorState } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import type { Problem } from "../notebook";
import type { Fix } from "../fixes/fixes";
import "./quickFixes.css";

/** The buttons below a message about the code. */
export const fixActions = (
  { fixes = [] }: Problem,
  apply: (fix: Fix) => void,
): Action[] =>
  fixes.map((fix) => ({ name: fix.label, apply: () => apply(fix) }));

type Found = { label: string; apply: (view: EditorView) => void };
/** What can be fixed in the line at `offset`, what is nearest to it first. */
export function fixesAt(state: EditorState, offset: number): Found[] {
  const line = state.doc.lineAt(offset);
  const found: (Found & { distance: number })[] = [];
  forEachDiagnostic(state, ({ actions = [] }, from, to) => {
    if (from > line.to || from < line.from) return;
    const distance = Math.max(from - offset, offset - to, 0);
    for (const { name, apply } of actions)
      if (!found.some(({ label }) => label === name))
        found.push({
          label: name,
          distance,
          apply: (view) => apply(view, from, to),
        });
  });
  return found.sort((a, b) => a.distance - b.distance);
}

/** Fixes what is nearest to the caret in its line. */
export function fixHere(view: EditorView) {
  const [first] = fixesAt(view.state, view.state.selection.main.head);
  first?.apply(view);
  return !!first;
}
