import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
  type SetStateAction,
} from "react";
import { receiveText, showCarets, type Caret } from "../../editor/otherCarets";
import type { Workspace } from "../../model";
import { sameShared, textIn } from "../../together/shared";
import type { Member, Place } from "../../together/messages";
import type { Editors } from "../../ui/editors";
import type { Bench, Together } from "./useTogether";

// How often others hear where the cursor is.
const placePause = 100;

/**
 * The workspace of the workbench. While people code together, each change goes
 * to the others in the same moment, and theirs arrive here. So the workspace,
 * the shared files and the open editors always hold the same text, also before
 * React has drawn anything.
 */
export function useSharedWorkspace(
  initial: Workspace,
  together: Together,
  // Whether this is the workspace of someone else.
  visiting: boolean,
) {
  const [workspace, show] = useState(initial);
  const live = useRef(initial);
  // Set once the editors exist.
  const editors = useRef<RefObject<Editors>>(undefined);
  const onReceive = useRef(() => {});
  const onRefused = useRef(() => {});

  const session = () => {
    const { current } = together.session;
    return current && (current.isHost || visiting) ? current : undefined;
  };
  const mayEdit = () => {
    const current = session();
    return (
      !current ||
      current.isHost ||
      current.canEdit ||
      current.state.phase === "over"
    );
  };

  function set(value: Workspace) {
    live.current = value;
    show(value);
  }
  const [setWorkspace] = useState(() => (change: SetStateAction<Workspace>) => {
    const before = live.current;
    const next = typeof change === "function" ? change(before) : change;
    if (next === before) return;
    // The others would not take it, so it must not look as if it had worked.
    if (!mayEdit() && !sameShared(before, next)) {
      // After the caller, which can be the editor in the middle of a change.
      setTimeout(() => {
        syncEditors();
        onRefused.current();
      });
      return;
    }
    session()?.files.send(before, next);
    set(next);
  });

  function syncEditors(texts?: Map<string, Parameters<typeof receiveText>[2]>) {
    for (const [id, view] of editors.current?.current.entries() ?? []) {
      const text = textIn(live.current, id);
      if (text !== undefined) receiveText(view, text, texts?.get(id));
    }
  }
  function receive(all = false) {
    const current = session();
    if (!current) return;
    const { files } = current;
    const before = live.current;
    const received = all ? files.receiveAll(before) : files.receive(before);
    if (!received.changed) return;
    let next = received.workspace;
    if (current.isHost) {
      next = files.settle(next);
      files.send(received.workspace, next);
    }
    set(next);
    syncEditors(received.texts);
    drawCarets();
    onReceive.current();
  }

  // The editors that show someone's cursor.
  const marked = useRef(new WeakSet<object>());
  function drawCarets() {
    const current = session();
    const views = editors.current?.current.entries() ?? [];
    const people = new Map(
      current?.state.members.map((member) => [member.id, member]),
    );
    const places = current?.places ?? [];
    for (const [id, view] of views) {
      const carets = places.flatMap(({ id: person, place }): Caret[] => {
        const member = people.get(person);
        if (!member || (place.cell ?? place.file) !== id) return [];
        const at = current!.files.find(place);
        if (!at) return [];
        const { name, color } = member;
        return [{ id: person, name, color, ...at }];
      });
      if (!carets.length && !marked.current.has(view)) continue;
      if (carets.length) marked.current.add(view);
      else marked.current.delete(view);
      showCarets(view, carets);
    }
  }

  const waiting = useRef(0);
  /** Tells the others where the cursor is, in this file or cell. */
  function moved(id: string) {
    if (!session()) return;
    clearTimeout(waiting.current);
    waiting.current = window.setTimeout(() => {
      const current = session();
      if (!current) return;
      const doc = live.current.files.find(
        (doc) => doc.id === id || doc.cells?.some((cell) => cell.id === id),
      );
      if (!doc) return current.moveTo();
      const where = { file: doc.id, ...(doc.id !== id && { cell: id }) };
      const range = editors.current?.current.peek(id)?.state.selection.main;
      current.moveTo(
        range ? current.files.place(where, range.anchor, range.head) : where,
      );
    }, placePause);
  }
  useEffect(() => () => clearTimeout(waiting.current), []);

  /** Where someone is, as the workbench opens it. */
  function locate(place: Place) {
    const doc = live.current.files.find(({ id }) => id === place.file);
    if (!doc) return;
    const at = session()?.files.find(place);
    const text = textIn(live.current, place.cell ?? doc.id) ?? "";
    const before = text.slice(0, at?.head ?? 0).split("\n");
    return {
      doc,
      cell: place.cell,
      line: at && before.length,
      col: at && before.at(-1)!.length + 1,
    };
  }

  return {
    workspace,
    live,
    setWorkspace,
    editors,
    onReceive,
    onRefused,
    receive,
    drawCarets,
    moved,
    locate,
    mayEdit: mayEdit(),
    textNow: (id: string) => textIn(live.current, id),
  };
}
export type SharedWorkspace = ReturnType<typeof useSharedWorkspace>;

/** Connects the workbench to the session, as long as it is on the page. */
export function useBench(together: Together, bench: Bench) {
  const latest = useRef(bench);
  latest.current = bench;
  useLayoutEffect(() => {
    const connected: Bench = {
      arrive: (session) => latest.current.arrive(session),
      receive: (all) => latest.current.receive(all),
      places: () => latest.current.places(),
    };
    together.bench.current = connected;
    // What came while this workbench was made.
    connected.receive();
    connected.places();
    return () => {
      if (together.bench.current === connected)
        together.bench.current = undefined;
    };
  }, []);
}

/** The people besides oneself, as they are listed everywhere. */
export const othersOf = (members: Member[], me: number) =>
  members.filter(({ id }) => id !== me);
