import { useEffect, useState } from "react";
import { fileNamed } from "../editor/vim/files";
import type { VimHost } from "../editor/vim/host";
import { t } from "../i18n/translate";
import type { Doc, Workspace } from "../model";
import type { Notify } from "../notice";
import { closeTabs } from "../workspace";
import type { Commands } from "./types";
import type { EditorNavigation } from "./useEditorNavigation";

// What Vim's commands do in the workbench: `:w`, `:q`, `gt`, `gd` and so on.
// Nothing here can lose work. `:q!` closes a tab and keeps the changes too.
export function useVim({
  enabled,
  workspace,
  file,
  beside,
  commands,
  navigation,
  save,
  closeInHost,
  notify,
}: {
  enabled: boolean;
  workspace: Workspace;
  file?: Doc;
  beside?: Doc;
  commands: Commands;
  navigation: EditorNavigation;
  save: () => void;
  // Set while another editor, such as VS Code, has the tabs.
  closeInHost?: () => void;
  notify: Notify;
}) {
  const [mode, setMode] = useState("normal");
  const [failed, setFailed] = useState(false);
  useCloseQuestion(enabled);
  // Turning them on again is a new try.
  useEffect(() => setFailed(false), [enabled]);
  const { files, tabs, active } = workspace;

  // Closing also goes on in the next file, so that the keyboard keeps working.
  function close(docs: Doc[]) {
    if (closeInHost) return closeInHost();
    const { active: next } = closeTabs(workspace, docs);
    const doc = files.find(({ id }) => id === next);
    if (doc) navigation.open({ doc }, [doc], (old) => closeTabs(old, docs));
    else commands.closeTabs(docs);
  }

  const host: VimHost = {
    save,
    saveAs: () =>
      notify(
        t(
          "Clover saves this file by itself. For a copy, duplicate it in the Explorer.",
        ),
        "hint",
      ),
    close: (which) =>
      close(
        files.filter((doc) =>
          which === "all" ? tabs.includes(doc.id) : doc.id === active,
        ),
      ),
    keepsChanges: () =>
      notify(
        t("Your changes are kept. History goes back to earlier versions."),
        "hint",
      ),
    openFile(name, onOtherSide) {
      const doc = fileNamed(name, file, files);
      if (!doc)
        return notify(t("No file here is called {name}.", { name }), "hint");
      if (onOtherSide && commands.openBeside) commands.openBeside(doc);
      else navigation.open({ doc });
    },
    toggleSides: () => commands.toggleSides?.(),
    onlyThisSide() {
      if (beside) commands.toggleSides?.();
    },
    goToTab(to) {
      const step = to === "next" ? 1 : -1;
      const at =
        typeof to === "number"
          ? to - 1
          : (tabs.indexOf(active) + step + tabs.length) % tabs.length;
      const doc = files.find(({ id }) => id === tabs[at]);
      if (doc && doc.id !== active) navigation.open({ doc });
    },
    definition: commands.goToDefinition,
    references: commands.findReferences,
    leave: navigation.leaveHere,
    goAlong: (direction) =>
      direction === "back" ? commands.goBack() : commands.goForward(),
    run: commands.run,
    help: () => commands.showDialog({ type: "guide", id: "vim" }),
    onMode: setMode,
  };
  return {
    mode: enabled && !failed ? mode : undefined,
    host: enabled ? host : undefined,
    onFailed() {
      setFailed(true);
      notify(
        t(
          "The Vim controls could not be downloaded. Check your connection, then turn them on again.",
        ),
        "error",
      );
    },
  };
}

// Ctrl+W deletes a word in Vim but closes the tab of a browser, which never tells
// the page. All that arrives is Ctrl, so a page that closes while it is the last
// key that went down in an editor asks first.
function useCloseQuestion(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let onlyCtrl = false;
    const down = (event: KeyboardEvent) => {
      onlyCtrl =
        event.key === "Control" &&
        event.target instanceof Element &&
        !!event.target.closest(".vim-keys");
    };
    const forget = () => (onlyCtrl = false);
    const ask = (event: BeforeUnloadEvent) => {
      if (onlyCtrl) event.preventDefault();
      forget();
    };
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", forget, true);
    window.addEventListener("blur", forget);
    window.addEventListener("beforeunload", ask);
    return () => {
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", forget, true);
      window.removeEventListener("blur", forget);
      window.removeEventListener("beforeunload", ask);
    };
  }, [enabled]);
}
