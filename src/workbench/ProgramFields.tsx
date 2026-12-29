import { Plus, X } from "lucide-react";
import { t } from "../i18n/translate";
import type { Doc } from "../model";
import { isCodeFile } from "../language";
import { mainFiles, programName, type Program } from "../project/programs";
import { IconButton } from "../ui/common";

/** Says what is wrong with a list of programs, if anything is. */
export function programProblem(programs: Program[]) {
  const names = new Set<string>();
  for (const { name } of programs) {
    if (!name.trim()) return t("Give each program a name.");
    if (names.has(name.trim()))
      return t("{name} is there twice.", { name: name.trim() });
    names.add(name.trim());
  }
}

// The programs of a project: how each starts and what it gets.
export function ProgramFields({
  programs,
  change,
  files,
  current,
}: {
  programs: Program[];
  change: (programs: Program[]) => void;
  files: Doc[];
  // The path of the program on show, which a new one starts with.
  current: string;
}) {
  const mains = mainFiles(files).map(({ name }) => name);
  const inputs = files
    .filter(({ name, cells }) => !cells && !isCodeFile(name))
    .map(({ name }) => name);
  const set = (at: number, patch: Partial<Program>) =>
    change(
      programs.map((program, i) =>
        i === at ? { ...program, ...patch } : program,
      ),
    );
  const listed = (paths: string[], path?: string) =>
    path && !paths.includes(path) ? [path, ...paths] : paths;
  // The file on show first, then those that no program starts with yet.
  const next =
    [current, ...mains].find(
      (path) =>
        mains.includes(path) && !programs.some(({ main }) => main === path),
    ) ?? mains[0];
  return (
    <fieldset>
      <legend>{t("Programs")}</legend>
      <p className="muted">
        {t(
          "What Run can start, such as your app and its tests. Choose one beside Run, and it starts whichever file is open.",
        )}
      </p>
      {programs.map((program, i) => (
        <div
          className="project-program"
          role="group"
          aria-label={program.name}
          key={i}
        >
          <label>
            <span>{t("Name")}</span>
            <input
              value={program.name}
              maxLength={60}
              spellCheck={false}
              autoCapitalize="none"
              onChange={(e) => set(i, { name: e.target.value })}
            />
          </label>
          <IconButton
            type="button"
            label={t("Remove {name}", { name: program.name })}
            onClick={() => change(programs.filter((_, at) => at !== i))}
          >
            <X />
          </IconButton>
          <label>
            <span>{t("Main file")}</span>
            <select
              value={program.main}
              onChange={(e) => set(i, { main: e.target.value })}
            >
              {listed(mains, program.main).map((path) => (
                <option key={path}>{path}</option>
              ))}
            </select>
          </label>
          <label>
            <span>{t("Arguments")}</span>
            <input
              className="code"
              value={program.args}
              placeholder={'--size 20 "two words"'}
              spellCheck={false}
              autoCapitalize="none"
              onChange={(e) => set(i, { args: e.target.value })}
            />
          </label>
          <label>
            <span>{t("Input")}</span>
            <select
              value={program.input ?? ""}
              onChange={(e) => set(i, { input: e.target.value || undefined })}
            >
              <option value="">{t("Typed in the terminal")}</option>
              {listed(inputs, program.input).map((path) => (
                <option key={path}>{path}</option>
              ))}
            </select>
          </label>
        </div>
      ))}
      <button
        type="button"
        className="border"
        disabled={!next}
        onClick={() =>
          change([
            ...programs,
            { name: programName(next, programs), main: next, args: "" },
          ])
        }
      >
        <Plus />
        {t("Add a program")}
      </button>
    </fieldset>
  );
}
