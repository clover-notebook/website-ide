import {
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { Doc, Workspace } from "../model";
import { leave, noTrail, step, type Place, type Trail } from "../places";
import { host } from "../host/host";
import { jump } from "../ui/Editor";
import { Editors } from "../ui/editors";
import { reveal } from "../ui/motion";
import type { Location } from "../ui/Sidebar";
import { openTabs } from "../workspace";

const cellElement = (id: string) =>
  document.querySelector(`[data-cell="${id}"]`);

// Tracks the mounted editors, the selected cell and the caret, and moves
// between them. An editor id is a cell id in a notebook, else the file id.
export function useEditorNavigation({
  workspace,
  setWorkspace,
  file,
  onOpen,
}: {
  workspace: Workspace;
  setWorkspace: Dispatch<SetStateAction<Workspace>>;
  file?: Doc;
  onOpen: (location: Location) => void;
}) {
  const [selected, select] = useState("");
  const [position, setPosition] = useState([1, 1]);
  const editors = useRef(new Editors());
  // The notebook assigns this to expand a collapsed chapter around a cell.
  const revealCell = useRef<(id: string) => void>(() => {});

  const currentId = () =>
    file?.cells?.find((c) => c.id === selected)?.id ??
    file?.cells?.find((c) => c.kind !== "markdown")?.id ??
    file?.id ??
    "";
  const currentEditor = () => editors.current.get(currentId());

  // With an edge, the caret goes to the first or last line of the cell.
  function focusCell(id: string, edge?: "first" | "last") {
    requestAnimationFrame(() => {
      revealCell.current(id);
      select(id);
      const view = editors.current.get(id);
      if (view && edge) {
        const { doc } = view.state;
        const { from } = doc.line(edge === "first" ? 1 : doc.lines);
        view.dispatch({ selection: { anchor: from } });
      }
      view?.focus();
      const element = cellElement(id);
      if (element) reveal(element);
    });
  }

  // Focus the newly mounted editor in the same commit as the tab change.
  // A deferred animation frame could lose the first shortcut to the tab button.
  const pending = useRef<Location | null>(null);
  useLayoutEffect(() => {
    const target = pending.current;
    if (!target || target.doc.id !== workspace.active) return;
    pending.current = null;
    const { doc, cell: cellId, line, col, len } = target;
    const view = editors.current.get(cellId ?? doc.id);
    if (cellId) {
      revealCell.current(cellId);
      select(cellId);
      cellElement(cellId)?.scrollIntoView({ block: "nearest" });
    }
    if (view && line) jump(view, line, col, len);
    else if (view && !doc.cells) view.focus();
  }, [workspace]);

  // Where the user is, to come back to it.
  const trail = useRef(noTrail);
  function here(): Place | undefined {
    if (!file) return;
    const id = currentId();
    const place = { file: file.id, cell: file.cells ? id : undefined };
    const state = editors.current.get(id)?.state;
    if (!state) return file.cells ? undefined : place;
    const { head } = state.selection.main;
    const { number, from, text } = state.doc.lineAt(head);
    return { ...place, line: number, col: head - from + 1, text };
  }
  // Answers whether there was a place to go to.
  function goAlong(direction: keyof Trail) {
    const next = step(trail.current, direction, here(), workspace.files);
    if (!next) return false;
    const { file: id, cell, line, col } = next.place;
    const doc = workspace.files.find((f) => f.id === id)!;
    show({ doc, cell, line, col });
    trail.current = next.trail;
    return true;
  }

  function open(
    location: Location,
    docs = [location.doc],
    change?: (old: Workspace) => Workspace,
  ) {
    const { doc, line, col } = location;
    if (host && doc.id !== workspace.active && workspace.files.includes(doc))
      return host.send({ type: "show", path: doc.name, line, column: col });
    leaveHere();
    show(location, docs, change);
  }
  function leaveHere() {
    trail.current = leave(trail.current, here());
  }
  function show(
    location: Location,
    docs = [location.doc],
    change = (old: Workspace) => openTabs(old, location.doc, docs),
  ) {
    const { doc } = location;
    pending.current = location;
    if (doc.id !== workspace.active) {
      setPosition([1, 1]);
      select("");
    }
    setWorkspace(change);
    onOpen(location);
  }
  // Going to the file on the other side with a click moves no cursor.
  function showPosition(id: string) {
    const state = editors.current.get(id)?.state;
    if (!state) return setPosition([1, 1]);
    const { head } = state.selection.main;
    const line = state.doc.lineAt(head);
    setPosition([line.number, head - line.from + 1]);
  }
  return {
    editors,
    showPosition,
    selected,
    select,
    position,
    setPosition,
    revealCell,
    currentId,
    currentEditor,
    focusCell,
    open,
    leaveHere,
    goAlong,
  };
}
export type EditorNavigation = ReturnType<typeof useEditorNavigation>;
