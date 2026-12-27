import { isolateHistory, redoDepth, undoDepth } from "@codemirror/commands";
import {
  Annotation,
  EditorState,
  StateField,
  type Transaction,
} from "@codemirror/state";

// In Vim, `u` takes back a whole command, such as everything typed between `i`
// and Escape. The editor's own history divides that at each new line and pause.
// So this keeps how deep the history was before each command.

const startsCommand = Annotation.define<true>();

/** Whether the next change is the first of a command. One object per editor. */
export const command = StateField.define<{ isNew: boolean }>({
  create: () => ({ isNew: true }),
  update: (value) => value,
});

const isUndoOrRedo = (tr: Transaction) =>
  tr.isUserEvent("undo") || tr.isUserEvent("redo");

const commandStarts = StateField.define<number[]>({
  create: () => [],
  update(starts, tr) {
    if (!tr.docChanged || isUndoOrRedo(tr)) return starts;
    const before = undoDepth(tr.startState);
    if (tr.annotation(startsCommand))
      starts = [...starts.filter((depth) => depth < before), before];
    // A long history drops its oldest entries.
    const dropped = before - undoDepth(tr.state);
    return dropped > 0
      ? starts.map((depth) => depth - dropped - 1).filter((depth) => depth >= 0)
      : starts;
  },
});

const markCommands = EditorState.transactionExtender.of((tr) =>
  tr.docChanged && !isUndoOrRedo(tr) && tr.startState.field(command).isNew
    ? { annotations: [startsCommand.of(true), isolateHistory.of("before")] }
    : null,
);
export const undoByCommand = [command, commandStarts, markCommands];

/** How deep the history is once the last command is taken back. */
export function depthAfterUndo(state: EditorState) {
  const depth = undoDepth(state);
  const starts = state.field(commandStarts, false) ?? [];
  return starts.findLast((start) => start < depth) ?? Math.max(0, depth - 1);
}

/** How deep it is once the command that was taken back is there again. */
export function depthAfterRedo(state: EditorState) {
  const depth = undoDepth(state);
  const all = depth + redoDepth(state);
  const starts = state.field(commandStarts, false) ?? [];
  const next = starts.find((start) => start > depth);
  if (next !== undefined) return Math.min(next, all);
  // Changes from before Vim was turned on are not divided into commands.
  return starts.includes(depth) ? all : Math.min(depth + 1, all);
}
