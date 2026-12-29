// Beside each line, who last changed it and when. Lines that were typed since
// the last commit have nobody yet.
import {
  RangeSet,
  StateEffect,
  StateField,
  type EditorState,
  type Extension,
} from "@codemirror/state";
import {
  gutter,
  GutterMarker,
  ViewPlugin,
  type ViewUpdate,
} from "@codemirror/view";
import { authorsNow, type Commit } from "../repositories/log.ts";
import { locale, t } from "../i18n/translate.ts";
import "./authors.css";

const pause = 400;

export const shortDate = (when: number) =>
  new Date(when).toLocaleDateString(locale(), { dateStyle: "medium" });

class AuthorMark extends GutterMarker {
  readonly commit: Commit | undefined;
  // Only the first of several lines of a commit says whose it is.
  readonly first: boolean;
  constructor(commit: Commit | undefined, first: boolean) {
    super();
    this.commit = commit;
    this.first = first;
  }
  eq(other: AuthorMark) {
    return other.commit?.sha === this.commit?.sha && other.first === this.first;
  }
  toDOM() {
    const mark = document.createElement("span");
    mark.className = "cm-author";
    const { commit } = this;
    if (commit)
      mark.title = `${commit.title}\n${commit.author}, ${shortDate(commit.when)}`;
    if (!this.first) return mark;
    mark.classList.add("cm-author-first");
    const name = document.createElement("span");
    name.textContent = commit ? commit.author : t("Not committed");
    mark.append(name);
    if (!commit) mark.classList.add("cm-author-none");
    else {
      const date = document.createElement("time");
      // Some languages write dates from right to left.
      date.dir = "auto";
      date.textContent = shortDate(commit.when);
      mark.append(date);
    }
    return mark;
  }
}

const showMarks = StateEffect.define<RangeSet<AuthorMark>>();

function marksFor(state: EditorState, committed: string, authors: Commit[]) {
  const now = authorsNow(committed, authors, state.doc.toString());
  // The end of the file has an empty line that belongs to nobody.
  if (state.doc.line(state.doc.lines).length === 0) now.pop();
  return RangeSet.of(
    now.map((commit, i) =>
      new AuthorMark(commit, !i || now[i - 1]?.sha !== commit?.sha).range(
        state.doc.line(i + 1).from,
      ),
    ),
  );
}

export function lineAuthors(
  { committed, authors }: { committed: string; authors: Commit[] },
  open: (sha: string) => void,
): Extension {
  const marks = StateField.define<RangeSet<AuthorMark>>({
    create: (state) => marksFor(state, committed, authors),
    update(value, { changes, docChanged, effects, state }) {
      for (const effect of effects)
        if (effect.is(showMarks)) return effect.value;
      if (!docChanged) return value;
      value = value.map(changes);
      // Comparing the whole text again waits for a pause in typing.
      changes.iterChangedRanges((_, __, from, to) => {
        const { from: start } = state.doc.lineAt(from);
        value = value.update({
          filterFrom: start,
          filterTo: to,
          filter: (at) => at < start || at > to,
        });
      });
      return value;
    },
  });
  const compareAgain = ViewPlugin.fromClass(
    class {
      timer = 0;
      update({ docChanged, view }: ViewUpdate) {
        if (!docChanged) return;
        clearTimeout(this.timer);
        this.timer = window.setTimeout(
          () =>
            view.dispatch({
              effects: showMarks.of(marksFor(view.state, committed, authors)),
            }),
          pause,
        );
      }
      destroy() {
        clearTimeout(this.timer);
      }
    },
  );
  return [
    marks,
    compareAgain,
    gutter({
      class: "cm-authors",
      markers: (view) => view.state.field(marks),
      domEventHandlers: {
        click(view, { from }) {
          const line = view.state.doc.lineAt(from).from;
          view.state.field(marks).between(line, line, (_, __, { commit }) => {
            if (commit) open(commit.sha);
            return false;
          });
          return true;
        },
      },
    }),
  ];
}
