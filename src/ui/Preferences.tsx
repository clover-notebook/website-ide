import { useState, type ReactNode } from "react";
import { Appearance } from "./Appearance";
import { CodeFontControl } from "./CodeFontControl";
import { Modal } from "./common";
import { MinimapControls } from "./MinimapControls";
import {
  fontSizes,
  indentations,
  parameterHelps,
  reveals,
  runLimits,
  standards,
  standardYears,
  cppStandards,
  cppStandardYears,
  restoreCppStandard,
  restoreStandard,
  type Settings,
} from "../model";
import {
  strictnessDetails,
  strictnessLevels,
  strictnessNames,
  strictnessOptions,
} from "../strictness";
import { docks } from "./Terminal";
import { msg, plural, t } from "../i18n/translate";
import {
  CodeXml,
  SquareTerminal,
  SlidersHorizontal,
  Palette,
} from "lucide-react";
import { LanguageControl } from "./LanguageControl";
import { GnuHelp } from "../workbench/setup/GnuHelp";
const tabs = [msg("Editor"), msg("Compiler"), msg("Terminal"), msg("Theme")];
// Settings save these English names, and the interface shows them translated.
const choices: Record<
  Settings["parameterHelp"] | Settings["reveal"] | Settings["dock"],
  string
> = {
  "Hold Ctrl": msg("Hold Ctrl"),
  Automatic: msg("Automatic"),
  Off: msg("Off"),
  "On run": msg("On run"),
  "On input or error": msg("On input or error"),
  Manual: msg("Manual"),
  Bottom: msg("Bottom"),
  Right: msg("Right"),
  Floating: msg("Floating"),
  "Full screen": msg("Full screen"),
};
const optimizationDetails: Record<Settings["optimization"], string> = {
  "0": msg(
    "Clang can make your program faster or smaller. Leave this off for quick builds and easier debugging.",
  ),
  "1": msg(
    "Basic optimizations can speed up your program with little extra compile time.",
  ),
  "2": msg(
    "Clang applies most speed optimizations. Builds take longer, but your program may run faster.",
  ),
  "3": msg(
    "Clang tries extra optimizations for speed. Builds may take longer and produce a larger file.",
  ),
  s: msg(
    "Clang favors a smaller WebAssembly file while keeping most speed optimizations.",
  ),
};

type Props = {
  s: Settings;
  change: (s: Partial<Settings>) => void;
  close: () => void;
  start: number;
  openSetup: () => void;
  openProject: () => void;
  startTour: () => void;
};
function Row({
  name,
  detail,
  help,
  control,
  children,
}: {
  name: string;
  detail?: string;
  // A button that explains more. A label can't contain it beside the control,
  // so the row needs the control's id then.
  help?: ReactNode;
  control?: string;
  children: ReactNode;
}) {
  if (help)
    return (
      <div className="pref">
        <label htmlFor={control}>
          {name}
          {detail && <small>{detail}</small>}
        </label>
        {help}
        {children}
      </div>
    );
  return (
    <label className="pref">
      <span>
        {name}
        {detail && <small>{detail}</small>}
      </span>
      {children}
    </label>
  );
}
export function Preferences({
  s,
  change,
  close,
  start,
  openSetup,
  openProject,
  startTour,
}: Props) {
  const [tab, go] = useState(start);
  function options<K extends keyof Settings>(
    key: K,
    values: readonly Settings[K][],
    label: (n: Settings[K]) => string = String,
  ) {
    return (
      <select
        value={String(s[key])}
        onChange={(e) =>
          change({ [key]: values[e.currentTarget.selectedIndex] })
        }
      >
        {values.map((n) => (
          <option key={String(n)} value={String(n)}>
            {label(n)}
          </option>
        ))}
      </select>
    );
  }
  function check(key: keyof Settings) {
    return (
      <input
        type="checkbox"
        checked={!!s[key]}
        onChange={(e) => change({ [key]: e.target.checked })}
      />
    );
  }
  return (
    <Modal title={t("Settings")} close={close} page={tab}>
      <nav className="pref-tabs">
        {[SlidersHorizontal, CodeXml, SquareTerminal, Palette].map(
          (Icon, i) => (
            <button
              key={i}
              className={tab === i ? "picked" : ""}
              onClick={() => go(i)}
            >
              <Icon />
              {t(tabs[i])}
            </button>
          ),
        )}
      </nav>
      {tab === 0 && (
        <>
          <LanguageControl
            language={s.language}
            change={(language) => change({ language })}
          />
          <CodeFontControl
            font={s.codeFont}
            change={(codeFont) => change({ codeFont })}
          />
          <Row name={t("Font size")}>
            {options("font", fontSizes, (n) => t("{size} px", { size: n }))}
          </Row>
          <Row
            name={t("Font ligatures")}
            detail={t("Draw pairs such as != and <= as one symbol.")}
          >
            {check("ligatures")}
          </Row>
          <Row name={t("Indentation")}>
            {options("indent", indentations, (n) =>
              plural(n, "{count} space", "{count} spaces"),
            )}
          </Row>
          <Row
            name={t("Find mistakes while you type")}
            detail={t("Clang underlines them shortly after you pause.")}
          >
            {check("liveCheck")}
          </Row>
          <Row
            name={t("Inline errors and warnings")}
            detail={t("Show the messages of Clang beside the code.")}
          >
            {check("inlineErrors")}
          </Row>
          <Row
            name={t("Function parameters")}
            detail={t(
              "Show the argument list while typing or hold Ctrl over a call. Ctrl+Shift+Space opens it on demand.",
            )}
          >
            {options("parameterHelp", parameterHelps, (choice) =>
              t(choices[choice]),
            )}
          </Row>
          <Row
            name={t("Information on hover")}
            detail={t(
              "Rest the pointer on a name to see its type and comment.",
            )}
          >
            {check("hoverInfo")}
          </Row>
          <Row name={t("Wrap long lines")}>{check("wrap")}</Row>
          <Row
            name={t("Suggest completions")}
            detail={t("Ctrl+Space always opens suggestions.")}
          >
            {check("autoComplete")}
          </Row>
          <Row
            name={t("Vim controls")}
            detail={t(
              "Edit with the keys and modes of Vim, in files and notebooks. Type :help in an editor for a short guide.",
            )}
          >
            {check("vim")}
          </Row>
          <Row
            name={t("First lines stay at the top")}
            detail={t(
              "While you scroll, you see which function, class and loop the code belongs to.",
            )}
          >
            {check("stickyLines")}
          </Row>
          <MinimapControls
            look={s.minimapLook}
            change={(minimapLook) => change({ minimapLook })}
            hidden={!s.minimap}
          />
          <Row name={t("Guided tour")} detail={t("Shows where everything is.")}>
            <button type="button" className="pref-button" onClick={startTour}>
              {t("Start")}
            </button>
          </Row>
        </>
      )}
      {tab === 1 && (
        <>
          <Row
            name={t("C standard")}
            detail={"Clang 22.1.8 · wasm32-wasi"}
            control="pref-c-standard"
            help={<GnuHelp language="c" on="GNU17" off="C17" />}
          >
            <select
              id="pref-c-standard"
              value={s.standard}
              onChange={(e) =>
                change({ standard: restoreStandard(e.currentTarget.value) })
              }
            >
              {standards.map((id) => (
                <option key={id} value={id}>
                  {id.toUpperCase()}
                  {standardYears[id] && ` · ${standardYears[id]}`}
                </option>
              ))}
            </select>
          </Row>
          <Row
            name={t("C++ standard")}
            detail={"Clang 22.1.8 · libc++ 23.1.2"}
            control="pref-cpp-standard"
            help={<GnuHelp language="c++" on="GNU++23" off="C++23" />}
          >
            <select
              id="pref-cpp-standard"
              value={s.cppStandard}
              onChange={(e) =>
                change({
                  cppStandard: restoreCppStandard(e.currentTarget.value),
                })
              }
            >
              {cppStandards.map((id) => (
                <option key={id} value={id}>
                  {id.toUpperCase()}
                  {cppStandardYears[id] && ` · ${cppStandardYears[id]}`}
                </option>
              ))}
            </select>
          </Row>
          <Row
            name={t("Optimization")}
            detail={t(optimizationDetails[s.optimization])}
          >
            {options(
              "optimization",
              ["0", "1", "2", "3", "s"] as const,
              (n) => "-O" + n,
            )}
          </Row>
          <Row
            name={t("Strictness")}
            detail={[
              t(strictnessDetails[s.strictness]),
              strictnessOptions(s.strictness),
            ].join(" ")}
          >
            {options("strictness", strictnessLevels, (level) =>
              t(strictnessNames[level]),
            )}
          </Row>
          <Row
            name={t("Run with checks")}
            detail={t(
              "Stop at the first memory or arithmetic error and show the affected line. These checks slow down execution.",
            )}
          >
            {check("runChecks")}
          </Row>
          <Row
            name={t("Guided setup")}
            detail={t("Choose the standards and the strictness with examples.")}
          >
            <button type="button" className="pref-button" onClick={openSetup}>
              {t("Open")}
            </button>
          </Row>
          <Row
            name={t("Project settings")}
            detail={t("Header folders and defines of this workspace.")}
          >
            <button type="button" className="pref-button" onClick={openProject}>
              {t("Open")}
            </button>
          </Row>
          <Row
            name={t("Link all source files")}
            detail={t(
              "Build every C and C++ file, not only the ones a program needs. Use a single main.",
            )}
          >
            {check("project")}
          </Row>
          <Row
            name={t("Program arguments")}
            detail={t("Quote values containing spaces.")}
          >
            <input
              type="text"
              placeholder={'--name "Clover"'}
              value={s.args}
              onChange={(e) => change({ args: e.target.value })}
            />
          </Row>
          <Row name={t("Run timeout")} detail={t("Pauses for terminal input.")}>
            {options("limit", runLimits, (n) =>
              n
                ? plural(n, "{count} second", "{count} seconds")
                : t("Unlimited"),
            )}
          </Row>
        </>
      )}
      {tab === 2 && (
        <>
          <Row name={t("Terminal position")}>
            {options("dock", docks, (dock) => t(choices[dock]))}
          </Row>
          <Row
            name={t("Open terminal")}
            detail={t(
              "Notebooks use inline output. Input and errors open the panel unless set to Manual.",
            )}
          >
            {options("reveal", reveals, (choice) => t(choices[choice]))}
          </Row>
          <Row name={t("Clear before each run")}>{check("clear")}</Row>
          <Row
            name={t("Plants in the empty terminal")}
            detail={t("A soft animation that makes way for your output.")}
          >
            {check("terminalLife")}
          </Row>
          <p className="muted note">
            {t(
              "Press Enter to send a line of input. Ctrl+D sends end of file. Use Ctrl+` to toggle the terminal.",
            )}
          </p>
        </>
      )}
      {tab === 3 && <Appearance settings={s} change={change} />}
      <div className="actions">
        <button className="primary" onClick={close}>
          {t("Done")}
        </button>
      </div>
    </Modal>
  );
}
