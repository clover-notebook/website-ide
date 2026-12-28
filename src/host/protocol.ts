// The messages between Clover Notebook and another editor that shows it, such as
// VS Code or CLion. docs/editors.md describes them. Both extensions depend on
// this file, so only add to it, and keep every message plain JSON.

/** A file of the project. Its path starts at the project's folder. */
export type HostFile = { path: string; base64: string };

export type FromHost =
  | {
      type: "open";
      // The notebook, by its path in the project.
      path: string;
      text: string;
      // The other files that its programs can include and read.
      files: HostFile[];
      scheme: "light" | "dark";
      // What an earlier page sent with "settings" and "libraries".
      settings?: unknown;
      libraries?: unknown;
      // The editor does not trust this project yet.
      untrusted?: boolean;
    }
  // The notebook changed outside of this page, for example by Undo or Git.
  | { type: "text"; text: string }
  | { type: "files"; changed: HostFile[]; removed: string[] }
  | { type: "scheme"; scheme: "light" | "dark" }
  | { type: "trusted" }
  // Asks for the latest text now, because the editor is about to save it.
  | { type: "flush"; id: number }
  | { type: "run-all" }
  | { type: "stop" };

export type ToHost =
  | { type: "ready" }
  | { type: "edit"; text: string }
  // Without a text, nothing changed since the last "edit".
  | { type: "flushed"; id: number; text?: string }
  | { type: "save" }
  // Closes the notebook, for `:q` in Vim. The editor asks about unsaved changes.
  | { type: "close" }
  | { type: "settings"; settings: unknown }
  | { type: "libraries"; libraries: unknown }
  | { type: "show"; path: string; line?: number; column?: number }
  // `created` is true for a file that the project does not have yet.
  | {
      type: "write";
      path: string;
      base64: string;
      created: boolean;
      show: boolean;
    }
  | { type: "rename"; path: string; to: string }
  | { type: "download"; name: string; base64: string }
  | { type: "browse"; url: string }
  // A shortcut that Clover does not use, for the editor around it.
  | {
      type: "key";
      key: string;
      code: string;
      keyCode: number;
      ctrlKey: boolean;
      shiftKey: boolean;
      altKey: boolean;
      metaKey: boolean;
    };
