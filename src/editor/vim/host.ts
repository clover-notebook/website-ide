import { Facet, type Extension } from "@codemirror/state";

// What Vim's commands ask of the app around the editor. The rest of Vim lives in
// engine.ts, which only those who turn it on download.
export type VimHost = {
  // Everything is saved already, so `:w` only shows that.
  save: () => void;
  // With a name after `:w`, which would save a copy in Vim.
  saveAs: () => void;
  // Closes the tab. The file stays in the workspace with all of its changes.
  close: (files: "this" | "all") => void;
  // After `:q!` and `:e!`, which throw changes away in Vim but never here.
  keepsChanges: () => void;
  openFile: (name: string, beside?: boolean) => void;
  toggleSides: () => void;
  onlyThisSide: () => void;
  // One tab on or back, or the tab with this number from 1.
  goToTab: (to: "next" | "previous" | number) => void;
  definition: () => void;
  references: () => void;
  // Before a jump, so that going back leads here.
  leave: () => void;
  goAlong: (direction: "back" | "forward") => void;
  run: () => void;
  help: () => void;
  onMode: (mode: string) => void;
  // In a notebook, from the last line of a cell to the next one, or from the
  // first line to the one before.
  leaveCell?: (step: 1 | -1) => void;
};
export const vimHost = Facet.define<() => VimHost | undefined>();

let engine: Extension | Promise<Extension> | undefined;
/** Vim for an editor that also has a `vimHost`. Needs a download only once. */
export function loadVim() {
  if (engine) return engine;
  const loading = import("./engine").then(({ vimKeys }) => (engine = vimKeys));
  engine = loading;
  // The next try downloads it again.
  loading.catch(() => (engine = undefined));
  return loading;
}
