import { useState } from "react";
import type { Ending } from "../../together/guest";
import type { Invitation } from "../../together/link";
import { cleanName } from "../../together/messages";
import { err } from "../../runtime/protocol";
import { t } from "../../i18n/translate";
import { Modal } from "../../ui/common";
import { NameField } from "./TogetherDialog";
import { savedName, saveName, type Together } from "./useTogether";
import "./together.css";

export function endingText(ending: Ending) {
  switch (ending) {
    case "refused":
      return t("The person who shares did not let you in.");
    case "removed":
      return t("The person who shares ended your visit.");
    case "ended":
      return t("The person who shares stopped sharing.");
    case "nobody":
      return t(
        "Nobody is sharing at this link now. Ask for a new link, or try again once the other person is back.",
      );
    case "full":
      return t("Too many people are here already. Try again later.");
    case "unsafe":
      return t(
        "The connection was not safe, so it was closed and nothing was shared. Ask for a new link.",
      );
    case "lost":
      return t(
        "The connection was lost. Check yours, then use the link again.",
      );
    case "left":
      return t("You left.");
  }
}

/** Opened by a link to join. The files open once the other person agrees. */
export function JoinDialog({
  invitation,
  together,
  suggested,
  close,
}: {
  invitation: Invitation;
  together: Together;
  suggested: string;
  close: () => void;
}) {
  const [name, setName] = useState(() => savedName() || suggested);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { guest } = together;
  const wanted = cleanName(name);
  const state = guest?.state;
  const trying = busy || (state && state.phase !== "over");
  async function join() {
    setBusy(true);
    setError("");
    saveName(wanted);
    together.forget();
    try {
      await together.join(wanted, invitation);
    } catch (problem) {
      setError(
        t(
          "This did not start. Check your connection, then try again. ({problem})",
          {
            problem: err(problem),
          },
        ),
      );
    }
    setBusy(false);
  }
  const cancel = () => {
    together.forget();
    close();
  };
  if (trying)
    return (
      <Modal title={t("Join and code together")} close={cancel}>
        <div className="together-code" role="status">
          {state?.phase === "waiting" ? (
            <>
              <p>
                {t(
                  "Waiting for the other person to let you in. They should see the same code:",
                )}
              </p>
              <strong dir="ltr">{state.code}</strong>
            </>
          ) : (
            <p>{t("Connecting…")}</p>
          )}
        </div>
        <div className="actions">
          <button data-focus onClick={cancel}>
            {t("Cancel")}
          </button>
        </div>
      </Modal>
    );
  const problem =
    error ||
    (state?.ending && state.ending !== "left" ? endingText(state.ending) : "");
  return (
    <Modal title={t("Join and code together")} close={cancel}>
      <form
        className="together-form"
        onSubmit={(e) => {
          e.preventDefault();
          void join();
        }}
      >
        <p>
          {t(
            "Someone invited you to write code with them. Their files open beside your own work, which stays as it is.",
          )}
        </p>
        <NameField name={name} change={setName} />
        <ul className="together-facts">
          <li>
            {t(
              "They see your name, your cursor and what you change in their files, and nothing of your own work.",
            )}
          </li>
          <li>
            {t(
              "Everything is encrypted from browser to browser. It passes through our relay, which can’t read it and stores nothing.",
            )}
          </li>
        </ul>
        {problem && (
          <p className="error" role="alert">
            {problem}
          </p>
        )}
        <div className="actions">
          <button type="button" onClick={cancel}>
            {t("Cancel")}
          </button>
          <button className="primary" disabled={!wanted}>
            {problem ? t("Try again") : t("Ask to join")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
