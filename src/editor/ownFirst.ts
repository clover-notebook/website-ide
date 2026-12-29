import {
  currentCompletions,
  selectedCompletionIndex,
  setSelectedCompletion,
  type Completion,
  type CompletionResult,
  type CompletionSection,
} from "@codemirror/autocomplete";
import { EditorView } from "@codemirror/view";
import "./ownFirst.css";
import { startsWord } from "./ownNames.ts";

// The list draws a heading before each group. Ours is only a line, and
// ownFirst.css shows it only between the two groups.
function section(name: string, rank: number): CompletionSection {
  return {
    name,
    rank,
    header() {
      const line = document.createElement("completion-section");
      line.className = "suggestion-line";
      line.setAttribute("aria-hidden", "true");
      return line;
    },
  };
}
const own = section("own", 0);
const others = section("others", 1);

/** The class of a row in the list, for the line between the groups. */
export const groupClass = ({ section }: Completion) =>
  section === own ? "own-name" : section === others ? "other-name" : "";

/** Suggestions with the names of the project above all others. */
export function ownFirst(
  from: number,
  options: Completion[],
  names: Set<string>,
  typed: string,
): CompletionResult {
  // The groups depend on what is typed, so they are made again for each letter.
  const grouped = (options: readonly Completion[], typed: string) =>
    options.map((option) => {
      const { label, type } = option;
      const isOwn =
        type !== "keyword" &&
        type !== "snippet" &&
        names.has(label) &&
        startsWord(label, typed);
      const section = isOwn ? own : others;
      return option.section === section ? option : { ...option, section };
    });
  return {
    from,
    options: grouped(options, typed),
    update(current, from, to, { state }) {
      const typed = state.sliceDoc(from, to);
      if (!/^\w*$/.test(typed)) return null;
      return { ...current, from, options: grouped(current.options, typed) };
    },
  };
}

/**
 * Selects a word that is already complete, such as "else", also below the
 * names of the project. Enter would write "elsewhere" instead.
 */
export const selectCompleteWord = EditorView.updateListener.of(
  ({ view, state, startState }) => {
    const options = currentCompletions(state);
    if (
      options[0]?.section !== own ||
      options === currentCompletions(startState)
    )
      return;
    const { head } = state.selection.main;
    const typed = /\w*$/.exec(
      state.sliceDoc(state.doc.lineAt(head).from, head),
    )![0];
    if (options[0].label === typed) return;
    const complete = options.findIndex(({ label }) => label === typed);
    if (complete < 0) return;
    // An editor can't change while it tells about a change.
    queueMicrotask(() => {
      if (
        currentCompletions(view.state) === options &&
        selectedCompletionIndex(view.state) === 0
      )
        view.dispatch({ effects: setSelectedCompletion(complete) });
    });
  },
);
