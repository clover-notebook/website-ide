import { useEffect, useMemo, useState } from "react";
import { namesIn, type FoundName } from "../editor/names";
import { languageOf } from "../language";
import type { Cell, Doc } from "../model";
import { isCSource } from "../workspace";

export type NameInFile = FoundName & { doc: Doc; cell?: string };

// A file or cell is replaced when it changes, so each is read only once.
const read = new WeakMap<Doc | Cell, FoundName[]>();
// Long enough to get far, short enough to keep typing smooth.
const slice = 12;

type Part = { doc: Doc; cell?: Cell };
const partsOf = (doc: Doc): Part[] =>
  !isCSource(doc)
    ? []
    : doc.cells
      ? doc.cells
          .filter(({ kind }) => kind !== "markdown")
          .map((cell) => ({ doc, cell }))
      : [{ doc }];

/**
 * The names that all files define. Reads them bit by bit, so a large project
 * does not hold up the window. `complete` is false until then.
 */
export function useNames(files: Doc[]) {
  const parts = useMemo(() => files.flatMap(partsOf), [files]);
  const [count, setCount] = useState(0);
  useEffect(() => {
    let timer = 0;
    let next = 0;
    function work() {
      const until = performance.now() + slice;
      while (next < parts.length && performance.now() < until) {
        const { doc, cell } = parts[next++];
        const part = cell ?? doc;
        if (!read.has(part))
          read.set(part, namesIn(part.source, languageOf(doc) === "c++"));
      }
      setCount(next);
      if (next < parts.length) timer = window.setTimeout(work);
    }
    work();
    return () => clearTimeout(timer);
  }, [parts]);
  const names = useMemo(
    () =>
      parts.slice(0, count).flatMap(({ doc, cell }): NameInFile[] =>
        (read.get(cell ?? doc) ?? []).map((name) => ({
          ...name,
          doc,
          cell: cell?.id,
        })),
      ),
    [parts, count],
  );
  return { names, complete: count >= parts.length };
}
