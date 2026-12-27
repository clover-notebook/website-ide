import { useState } from "react";
import { replaceInFiles } from "../findInFiles";
import { historyLimit, sameContents } from "../history";
import { plural, t } from "../i18n/translate";
import type { Doc, Workspace } from "../model";
import type { Notify } from "../notice";
import type { ReplaceText } from "../ui/Search";
import type { History } from "./useHistory";

const short = (text: string) =>
  text.length > 30 ? text.slice(0, 29) + "…" : text;

/**
 * Replaces text in the files, and can take the last time back. History only
 * keeps the versions of a few files, and this can change hundreds.
 */
export function useReplaceText({
  workspace,
  history,
  notify,
}: {
  workspace: Workspace;
  history: History;
  notify: Notify;
}) {
  const [last, setLast] = useState<{
    before: Map<string, Doc>;
    after: Doc[];
    message: string;
  }>();

  const replaceText: ReplaceText = (query, replacement, only) => {
    const {
      workspace: next,
      count,
      files,
    } = replaceInFiles(workspace, query, replacement, only);
    if (!count) return;
    history.because({
      kind: "text",
      detail: `${short(query.text)} → ${short(replacement)}`,
      keep: files.length <= historyLimit || undefined,
    })(next);
    const message = plural(
      count,
      "Replaced {count} match in {files}",
      "Replaced {count} matches in {files}",
      {
        files:
          files.length === 1
            ? files[0].name
            : plural(files.length, "{count} file", "{count} files"),
      },
    );
    const changed = new Set(files.map(({ id }) => id));
    setLast({
      before: new Map(
        workspace.files
          .filter(({ id }) => changed.has(id))
          .map((doc) => [doc.id, doc]),
      ),
      after: files,
      message,
    });
  };

  function undo() {
    if (!last) return;
    // A file that was edited since keeps those edits.
    const same = new Set(
      last.after
        .filter((doc) => {
          const now = workspace.files.find(({ id }) => id === doc.id);
          return now && sameContents(now, doc);
        })
        .map(({ id }) => id),
    );
    history.because({ kind: "restored" })((old) => ({
      ...old,
      files: old.files.map((doc) => {
        const { source, cells } =
          (same.has(doc.id) && last.before.get(doc.id)) || doc;
        return same.has(doc.id) ? { ...doc, source, cells } : doc;
      }),
    }));
    const left = last.after.length - same.size;
    setLast(undefined);
    if (left)
      notify(
        plural(
          left,
          "{count} file changed since, so it stays as it is",
          "{count} files changed since, so they stay as they are",
        ),
        "hint",
      );
    else notify(t("Took the replacement back"));
  }

  return {
    replaceText,
    replaced: last && { message: last.message, undo },
  };
}
