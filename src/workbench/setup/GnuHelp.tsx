import type { Language } from "../../language";
import { HelpTip } from "../../ui/HelpTip";
import { t } from "../../i18n/translate";
import { gnuExamples, gnuShortcut } from "./gnuExamples";

/** Explains the extensions of GCC, beside a choice that turns them on. */
export function GnuHelp({
  language,
  on = t("On"),
  off = t("Off"),
}: {
  language: Language;
  // What the two choices are called there.
  on?: string;
  off?: string;
}) {
  return (
    <HelpTip label={t("About GNU extensions")} title={t("GNU extensions")}>
      <p>
        {t(
          "Small additions that the compilers GCC and Clang made to the official language.",
        )}
      </p>
      <dl>
        <dt>{on}</dt>
        <dd>
          {t(
            "More shortcuts, and code copied from the internet works more often.",
          )}
        </dd>
        <dt>{off}</dt>
        <dd>
          {t(
            "Closer to the official language, so your code is easier to use with other compilers, such as Visual Studio's.",
          )}
        </dd>
      </dl>
      {[gnuShortcut, gnuExamples[language]].map(({ code, detail }) => (
        <div key={code}>
          <pre>{code}</pre>
          <p>{t(detail)}</p>
        </div>
      ))}
    </HelpTip>
  );
}
