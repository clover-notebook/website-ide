import type { GuestSession } from "../../together/guest";
import { rich } from "../../i18n/rich";
import { t } from "../../i18n/translate";
import { endingText } from "./JoinDialog";
import "./together.css";

/** Above the editor while someone else's workspace is open. */
export function VisitBar({
  guest,
  person,
  leave,
  keep,
  close,
}: {
  guest: GuestSession;
  // Who shares it.
  person: string;
  leave: () => void;
  // Afterwards: keeps a copy in this browser, or goes back without one.
  keep: () => void;
  close: () => void;
}) {
  const { phase, ending, connected } = guest.state;
  if (phase === "over" && ending)
    return (
      <div className="together-bar over" role="group" aria-label={t("Visit")}>
        <span role="status">
          {endingText(ending)} {t("These files are not saved in your browser.")}
        </span>
        <button className="border" onClick={keep}>
          {t("Keep a copy")}
        </button>
        <button className="border" onClick={close}>
          {t("Back to my work")}
        </button>
      </div>
    );
  return (
    <div className="together-bar" role="group" aria-label={t("Visit")}>
      <span role="status">
        {!connected
          ? t("Connection lost. What you write is sent once it is back…")
          : guest.canEdit
            ? rich("You are in the workspace of <b>{person}</b>.", { person })
            : rich(
                "You are in the workspace of <b>{person}</b> and can only look.",
                { person },
              )}
      </span>
      <button className="border" onClick={leave}>
        {t("Leave")}
      </button>
    </div>
  );
}
