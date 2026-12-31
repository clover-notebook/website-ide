import { useRef, useState } from "react";
import { t } from "../i18n/translate";
import { isCodeFile } from "../language";
import type { Doc, Workspace } from "../model";
import type { Notify } from "../notice";

export type Trial = {
  key: number;
  /** The id of its file. */
  file: string;
  name: string;
  parameters: string[];
};

/** Which function is being tried beside the code. */
export function useTrial(
  workspace: Workspace,
  { notify, askTrust }: { notify: Notify; askTrust: () => void },
) {
  const [trial, setTrial] = useState<Trial>();
  const count = useRef(0);

  async function start(file: Doc | undefined, offset: number | undefined) {
    if (file?.cells)
      return notify(
        t("Functions in a notebook can't be tried yet. Run its cell instead."),
        "hint",
      );
    if (!file || !isCodeFile(file.name) || offset === undefined)
      return notify(t("Put the cursor inside of a function first."), "hint");
    // It runs with each change, without another click.
    if (workspace.untrusted) return askTrust();
    const { functionAt } = await import("../tryout/read");
    const { file: place, reading } = functionAt(file, workspace.files, offset);
    if ("problem" in reading) return notify(reading.problem, "hint");
    setTrial({
      key: count.current++,
      file: place.id,
      name: reading.fn.fullName,
      parameters: reading.fn.parameters.map(({ name }) => name),
    });
  }

  return {
    trial,
    /** Missing in another workspace, or once it was deleted. */
    file: trial && workspace.files.find(({ id }) => id === trial.file),
    start,
    close: () => setTrial(undefined),
  };
}
