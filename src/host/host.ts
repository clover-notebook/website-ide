import type { FromHost, ToHost } from "./protocol.ts";

// Clover Notebook can run inside another editor, which then owns the files. That
// editor opens the page with ?host= and its name, and exchanges the messages of
// protocol.ts with it. Without that, `host` is undefined and nothing changes.

type Listener = (message: FromHost) => void;
export type Host = {
  send: (message: ToHost) => void;
  /** Returns how to stop listening. */
  listen: (listener: Listener) => () => void;
};

// CLion has the page in a browser of its own, and offers this function.
type Bridge = { cloverHost?: (message: string) => void };

// An extension brings its own copy of the page and opens it on this computer.
// On the website, a stranger's page could otherwise pose as an editor.
const isExtension = () =>
  "cloverHost" in window ||
  ["127.0.0.1", "localhost"].includes(location.hostname);

function connect(): Host | undefined {
  // Unit tests run without a page.
  if (typeof location === "undefined") return;
  if (!new URLSearchParams(location.search).has("host")) return;
  if (!isExtension()) return;
  const listeners = new Set<Listener>();
  addEventListener("message", ({ source, data }: MessageEvent) => {
    // The page around this one, or the script that CLion runs in this one.
    if (source !== parent && source !== window) return;
    if (typeof data?.clover?.type !== "string") return;
    for (const listener of listeners) listener(data.clover);
  });
  return {
    send(message) {
      const bridge = (window as Bridge).cloverHost;
      if (bridge) bridge(JSON.stringify(message));
      // Its address changes with every window of the editor. Nothing here is
      // secret from the page that already has the notebook.
      else if (parent !== window) parent.postMessage({ clover: message }, "*");
    },
    listen(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export const host = connect();
