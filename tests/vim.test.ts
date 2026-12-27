import assert from "node:assert/strict";
import test from "node:test";
import { history, redo, undo, undoDepth } from "@codemirror/commands";
import { EditorState, type Transaction } from "@codemirror/state";
import { fileNamed } from "../src/editor/vim/files.ts";
import {
  command,
  depthAfterRedo,
  depthAfterUndo,
  undoByCommand,
} from "../src/editor/vim/undo.ts";
import type { Doc } from "../src/model.ts";

const files = ["main.c", "src/list.c", "src/list.h", "test/list.c"].map(
  (name) => ({ id: name, name }) as Doc,
);
const named = (name: string, from?: string) =>
  fileNamed(
    name,
    files.find((file) => file.name === from),
    files,
  )?.name;

test(":e finds a file by its path from the open file or the workspace", () => {
  assert.equal(named("list.h", "src/list.c"), "src/list.h");
  assert.equal(named("../main.c", "src/list.c"), "main.c");
  assert.equal(named("src/list.c", "test/list.c"), "src/list.c");
  assert.equal(named("./src/list.c", "main.c"), "src/list.c");
  assert.equal(named("main.c"), "main.c");
});

test(":e takes a name alone only when one file has it", () => {
  assert.equal(named("list.h", "main.c"), "src/list.h");
  assert.equal(named("list.c", "main.c"), undefined);
  assert.equal(named("nothing.c", "main.c"), undefined);
});

// An editor without a page, whose commands are typed one change at a time.
function editor(options: Parameters<typeof history>[0] = {}) {
  let state = EditorState.create({
    extensions: [history(options), undoByCommand],
  });
  const dispatch = (tr: Transaction) => void (state = tr.state);
  const goTo = (step: typeof undo, depth: number) => {
    while (undoDepth(state) !== depth && step({ state, dispatch }));
  };
  return {
    type(...changes: string[]) {
      state.field(command).isNew = true;
      for (const insert of changes) {
        dispatch(
          state.update({
            changes: { from: state.doc.length, insert },
            userEvent: "input.type",
          }),
        );
        state.field(command).isNew = false;
      }
    },
    undo: () => goTo(undo, depthAfterUndo(state)),
    redo: () => goTo(redo, depthAfterRedo(state)),
    text: () => state.doc.toString(),
  };
}

test("u takes back a whole Vim command, and Ctrl+R brings it back", () => {
  // Without a delay every change is a step of its own in the history.
  const edit = editor({ newGroupDelay: 0, joinToEvent: () => false });
  edit.type("a", "b", "c");
  edit.type("d");
  edit.type("e", "f");
  const texts = ["abcdef", "abcd", "abc", ""];
  for (const text of texts.slice(1)) {
    edit.undo();
    assert.equal(edit.text(), text);
  }
  for (const text of texts.toReversed().slice(1)) {
    edit.redo();
    assert.equal(edit.text(), text);
  }
  edit.undo();
  edit.type("x", "y");
  edit.undo();
  assert.equal(edit.text(), "abcd");
});

test("u still takes back whole commands once the history is full", () => {
  const edit = editor({
    newGroupDelay: 0,
    joinToEvent: () => false,
    minDepth: 10,
  });
  for (let i = 0; i < 60; i++) edit.type("a", "b", "c");
  for (let left = 59; left > 57; left--) {
    edit.undo();
    assert.equal(edit.text(), "abc".repeat(left));
  }
});
