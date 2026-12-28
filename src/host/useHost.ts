import {
  useEffect,
  useLayoutEffect,
  useRef,
  type Dispatch,
  type SetStateAction,
} from "react";
import { serialize, type Doc, type Settings, type Workspace } from "../model";
import { defaultTheme } from "../theme";
import { host } from "./host";
import { changesFor, withFiles, withText } from "./project";
import type { FromHost } from "./protocol";

// Long enough to send a word at once, and to keep a program that prints a lot
// from sending the whole notebook again and again.
const typingPause = 150;
const runningPause = 1500;

/** Keeps the notebook on show and the other editor around it in step. Does
 * nothing when Clover Notebook runs on its own. Returns what has the
 * other editor save or close the notebook. */
export function useHost({
  workspace,
  setWorkspace,
  settings,
  setSettings,
  busy,
  run,
  stop,
}: {
  workspace: Workspace;
  setWorkspace: Dispatch<SetStateAction<Workspace>>;
  settings: Settings;
  setSettings: Dispatch<SetStateAction<Settings>>;
  busy: boolean;
  run: () => void;
  stop: () => void;
}) {
  // The first workspace only has the notebook in a tab.
  const notebook = useRef(workspace.active).current;
  const doc = workspace.files.find(({ id }) => id === notebook);
  const files = useRef(workspace.files);
  // Documents that the other editor has exactly as they are here.
  const theirs = useRef(new WeakSet<Doc>(workspace.files)).current;
  const timer = useRef(0);
  const latest = useRef({ doc, run, stop });
  latest.current = { doc, run, stop };

  // The notebook as text, or undefined if the other editor has it already.
  function unsent() {
    clearTimeout(timer.current);
    const { doc } = latest.current;
    if (!doc || theirs.has(doc)) return;
    theirs.add(doc);
    return serialize(doc);
  }
  function sendText() {
    const text = unsent();
    if (text !== undefined) host?.send({ type: "edit", text });
  }

  useLayoutEffect(() => {
    if (!host) return;
    const before = files.current;
    files.current = workspace.files;
    if (before !== workspace.files) {
      const changes = changesFor(before, workspace.files, {
        notebook,
        shown: workspace.active,
        theirs: (doc) => theirs.has(doc),
      });
      for (const change of changes) {
        // The renamed file must have the latest text.
        if (change.type === "rename") sendText();
        host.send(change);
      }
      for (const doc of workspace.files)
        if (doc.id !== notebook) theirs.add(doc);
    }
    // Other files open in the other editor.
    if (workspace.active !== notebook)
      setWorkspace((old) => ({ ...old, active: notebook, tabs: [notebook] }));
  }, [workspace]);

  useEffect(() => {
    if (!host || !doc || theirs.has(doc)) return;
    timer.current = window.setTimeout(
      sendText,
      busy ? runningPause : typingPause,
    );
    return () => clearTimeout(timer.current);
  }, [doc, busy]);

  // A shortcut or a click can close the notebook in the other editor, which must
  // have the last words by then.
  useEffect(() => {
    if (!host) return;
    const leave = (event: KeyboardEvent) => {
      const { ctrlKey, metaKey, altKey, key } = event;
      if (ctrlKey || metaKey || altKey || /^F\d+$/.test(key)) sendText();
    };
    addEventListener("keydown", leave, true);
    addEventListener("blur", sendText);
    return () => {
      removeEventListener("keydown", leave, true);
      removeEventListener("blur", sendText);
    };
  }, []);

  const first = useRef(settings);
  useEffect(() => {
    if (settings !== first.current) host?.send({ type: "settings", settings });
  }, [settings]);

  useEffect(
    () =>
      host?.listen((message: FromHost) => {
        switch (message.type) {
          case "text":
            return setWorkspace((old) => ({
              ...old,
              files: old.files.map((doc) => {
                if (doc.id !== notebook) return doc;
                const next = withText(doc, message.text);
                theirs.add(next);
                return next;
              }),
            }));
          case "files":
            return setWorkspace((old) => {
              const next = withFiles(
                old,
                notebook,
                message.changed,
                message.removed,
              );
              for (const doc of next.files)
                if (doc.id !== notebook) theirs.add(doc);
              return next;
            });
          case "scheme":
            return setSettings((old) =>
              old.themeFromSystem
                ? { ...old, ...defaultTheme(message.scheme) }
                : old,
            );
          case "trusted":
            return setWorkspace(({ untrusted: _, ...old }) => old);
          case "flush": {
            const { doc } = latest.current;
            if (!doc) return;
            // Its own words, so that saving a file without changes changes
            // nothing.
            const text = unsent();
            return host?.send({ type: "flushed", id: message.id, text });
          }
          case "run-all":
            return latest.current.run();
          case "stop":
            return latest.current.stop();
        }
      }),
    [],
  );

  return (type: "save" | "close") => {
    // An editor may not save a file that it believes has no changes, so it must
    // know the last words first.
    sendText();
    host?.send({ type });
  };
}
