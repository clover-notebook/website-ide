import { useEffect, useMemo, useRef, useState } from "react";
import type { Doc } from "../model";
import type { Notify } from "../notice";
import { pathBefore } from "../repositories/undo";
import { readAuthors, type Commit } from "../repositories/log";
import { err } from "../runtime/protocol";
import type { RepositoryState } from "./useRepository";
import { t } from "../i18n/translate";

export type ShownAuthors = {
  id: string;
  committed: string;
  authors: Commit[];
};

// Where a file is in the last commit, also after it was renamed since. Nothing
// for a new file.
export function committedPath(
  { opened, changes }: RepositoryState,
  { name }: Doc,
) {
  const change = changes.find(({ path }) => path === name);
  if (change) return pathBefore(change);
  return opened && Object.hasOwn(opened.files, name) ? name : undefined;
}

// Shows beside the lines of one file who last changed them, until the user has
// seen enough.
export function useAuthors({
  repository,
  open,
  notify,
}: {
  repository: RepositoryState;
  // Opens a file as text.
  open: (doc: Doc) => void;
  notify: Notify;
}) {
  const [shown, setShown] = useState<ShownAuthors>();
  const [wanted, setWanted] = useState<Doc>();
  // Only the last question counts, however long each takes.
  const request = useRef(0);
  const { opened } = repository;
  const base = opened && `${opened.id} ${opened.branch} ${opened.commit}`;

  async function load(doc: Doc) {
    const id = ++request.current;
    const path = committedPath(repository, doc);
    if (!opened || path === undefined) return hide();
    try {
      const [committed, authors] = await Promise.all([
        repository.readCommitted(path),
        repository.ask((session) => readAuthors(session, path, opened.commit)),
      ]);
      if (id === request.current)
        setShown({ id: doc.id, committed: committed.source, authors });
    } catch (problem) {
      if (id !== request.current) return;
      hide();
      notify(
        t("Can’t show who changed each line. {problem}", {
          problem: err(problem),
        }),
        "error",
      );
    }
  }
  function hide() {
    request.current++;
    setShown(undefined);
    setWanted(undefined);
  }
  // Also after a commit, which gives its lines an author.
  useEffect(() => {
    if (wanted) void load(wanted);
  }, [wanted, base]);

  return {
    shown: useMemo(() => shown, [shown]),
    hide,
    // Missing where nobody could know.
    toggle: (doc: Doc) =>
      !doc.cells && !doc.bytes && committedPath(repository, doc) !== undefined
        ? () => {
            if (wanted?.id === doc.id) return hide();
            open(doc);
            setShown(undefined);
            setWanted(doc);
          }
        : undefined,
    isShown: (doc?: Doc) => !!doc && wanted?.id === doc.id,
  };
}
