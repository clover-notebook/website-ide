import { useRef, useState, type DragEvent } from "react";
import type { Doc } from "../model";
import { isReversed } from "../ui/direction";

// The first tab whose middle is after the pointer, or null after the last tab.
function tabAfter(e: DragEvent) {
  const tabs =
    e.currentTarget.querySelectorAll<HTMLElement>(".tab:not(.leaving)");
  const reversed = isReversed(e.currentTarget);
  for (const tab of tabs) {
    const { left, width } = tab.getBoundingClientRect();
    if (e.clientX < left + width / 2 !== reversed) return tab.dataset.item!;
  }
  return null;
}

// Drags tabs to a new place in the tab bar. `changes` tells whether dropping
// them there would move anything.
export function useTabDrag(
  changes: (files: Doc[], before: string | null) => boolean,
  move: (files: Doc[], before: string | null) => void,
  // Drops a tab on the editor. `side` is the id of the file there, if there are
  // two files side by side.
  place?: (file: Doc, side?: string) => void,
) {
  const dragged = useRef<Doc[] | null>(null);
  // Where the tabs would land, while the pointer is over the tab bar.
  const [drop, setDrop] = useState<{ files: Doc[]; before: string | null }>();
  const stopPlacing = useRef(() => {});
  // The editor is elsewhere on the page, and takes dropped text by itself.
  function allowPlacing(area: Element | null | undefined, file: Doc) {
    if (!area || !place) return;
    let over: HTMLElement | undefined;
    const show = (element?: HTMLElement) => {
      if (element === over) return;
      over?.removeAttribute("data-drop");
      element?.setAttribute("data-drop", "");
      over = element;
    };
    const sideAt = (e: Event) =>
      (e.target as Element).closest<HTMLElement>(".sides.two > .side-file");
    const events = {
      dragover(e: globalThis.DragEvent) {
        if ((e.target as Element).closest(".terminal")) return show();
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer!.dropEffect = "move";
        show(sideAt(e) ?? (area as HTMLElement));
      },
      dragleave(e: globalThis.DragEvent) {
        if (!area.contains(e.relatedTarget as Node | null)) show();
      },
      drop(e: globalThis.DragEvent) {
        if ((e.target as Element).closest(".terminal")) return;
        e.preventDefault();
        e.stopPropagation();
        const side = sideAt(e)?.dataset.file;
        end();
        place(file, side);
      },
    };
    for (const [name, handle] of Object.entries(events))
      area.addEventListener(name, handle as EventListener, true);
    stopPlacing.current = () => {
      show();
      for (const [name, handle] of Object.entries(events))
        area.removeEventListener(name, handle as EventListener, true);
    };
  }
  function end() {
    stopPlacing.current();
    stopPlacing.current = () => {};
    dragged.current = null;
    setDrop(undefined);
  }
  return {
    drop,
    start: (e: DragEvent, files: Doc[]) => {
      dragged.current = files;
      e.dataTransfer.effectAllowed = "move";
      // Firefox starts a drag only when it carries data.
      e.dataTransfer.setData("text/plain", "");
      if (files.length === 1)
        allowPlacing(
          e.currentTarget.closest("main")?.querySelector(".content"),
          files[0],
        );
    },
    // Files dragged from the computer keep going to the window's own handler.
    bar: {
      onDragOver: (e: DragEvent) => {
        const files = dragged.current;
        if (!files) return;
        e.preventDefault();
        e.stopPropagation();
        // Ctrl may still be held after Ctrl+click, which would mean a copy.
        e.dataTransfer.dropEffect = "move";
        const before = tabAfter(e);
        if (!changes(files, before)) setDrop(undefined);
        else if (drop?.before !== before || drop.files !== files)
          setDrop({ files, before });
      },
      onDragLeave: (e: DragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          setDrop(undefined);
      },
      onDrop: (e: DragEvent) => {
        if (!dragged.current) return;
        e.preventDefault();
        e.stopPropagation();
        move(dragged.current, tabAfter(e));
        end();
      },
      onDragEnd: end,
    },
  };
}
