import { useRef, useState } from "react";
import {
  Copy,
  Eye,
  LockKeyhole,
  Navigation,
  Pencil,
  UserX,
} from "lucide-react";
import type { Member, Role } from "../../together/messages";
import { cleanName, longestName } from "../../together/messages";
import type { Notify } from "../../notice";
import { err } from "../../runtime/protocol";
import { keyNames, t } from "../../i18n/translate";
import { rich } from "../../i18n/rich";
import { Modal } from "../../ui/common";
import { mostGuests } from "../../together/limits";
import { Face } from "./People";
import { useSlow } from "./useSettled";
import { savedName, saveName, type Together } from "./useTogether";
import "./together.css";

export function NameField({
  name,
  change,
}: {
  name: string;
  change: (name: string) => void;
}) {
  return (
    <label className="together-name">
      {t("Your name, for the others")}
      <input
        data-focus
        autoComplete="nickname"
        spellCheck={false}
        maxLength={longestName}
        value={name}
        onChange={(e) => change(e.target.value)}
      />
    </label>
  );
}

/** Before anything is shared: what will happen, and a name. */
function StartForm({
  start,
  suggested,
  close,
}: {
  // Answers with what stands in the way, if anything does.
  start: (name: string) => Promise<string | undefined>;
  suggested: string;
  close: () => void;
}) {
  const [name, setName] = useState(() => savedName() || suggested);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");
  const wanted = cleanName(name);
  async function submit() {
    setStarting(true);
    setError("");
    saveName(wanted);
    try {
      setError((await start(wanted)) ?? "");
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
    setStarting(false);
  }
  return (
    <form
      className="together-form"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <p>
        {t(
          "Write in this workspace with other people at the same time. They only need the link, and no account.",
        )}
      </p>
      <NameField name={name} change={setName} />
      <ul className="together-facts">
        <li>
          {t("Nobody gets in before you say yes, and you can remove anyone.")}
        </li>
        <li>
          {t(
            "Whoever you let in can read every file of this workspace and keep a copy.",
          )}
        </li>
        <li>
          {t(
            "Everything is encrypted from browser to browser. It passes through our relay, which can’t read it and stores nothing.",
          )}
        </li>
      </ul>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        <button type="button" onClick={close}>
          {t("Cancel")}
        </button>
        <button className="primary" disabled={starting || !wanted}>
          {starting ? t("Starting…") : t("Start and get the link")}
        </button>
      </div>
    </form>
  );
}

function Person({
  member,
  me,
  goTo,
  changeRole,
  remove,
}: {
  member: Member;
  me: number;
  goTo?: () => void;
  changeRole?: (role: Role) => void;
  remove?: () => void;
}) {
  const { id, name, role, away } = member;
  const about = away
    ? t("Connection lost")
    : id === 0
      ? t("Shares this workspace")
      : role === "view"
        ? t("Can only look")
        : t("Can edit");
  return (
    <li>
      <Face member={member} />
      <span>
        <b>{id === me ? t("{name} (you)", { name }) : name}</b>
        {!changeRole && <small>{about}</small>}
      </span>
      {goTo && (
        <button
          className="icon"
          aria-label={t("Go to where {name} is", { name })}
          title={t("Go to where {name} is", { name })}
          onClick={goTo}
        >
          <Navigation />
        </button>
      )}
      {changeRole && (
        <select
          aria-label={t("What {name} can do", { name })}
          value={role}
          onChange={(e) => changeRole(e.target.value as Role)}
        >
          <option value="edit">{t("Can edit")}</option>
          <option value="view">{t("Can only look")}</option>
        </select>
      )}
      {remove && (
        <button
          className="icon"
          aria-label={t("Remove {name}", { name })}
          title={t("Remove {name}", { name })}
          onClick={remove}
        >
          <UserX />
        </button>
      )}
    </li>
  );
}

export function TogetherDialog({
  together,
  suggested,
  start,
  goTo,
  notify,
  close,
}: {
  together: Together;
  suggested: string;
  // Answers with what stands in the way, if anything does.
  start: (name: string) => Promise<string | undefined>;
  // Missing for people who are nowhere in the files.
  goTo: (member: Member) => (() => void) | undefined;
  notify: Notify;
  close: () => void;
}) {
  const { host, guest } = together;
  const session = host ?? guest;
  const link = useRef<HTMLInputElement>(null);
  const state = session?.state;
  const slow = useSlow(!!host && !state?.connected);
  if (!session || !state || (guest && guest.state.phase !== "in"))
    return (
      <Modal title={t("Code together")} close={close}>
        <StartForm start={start} suggested={suggested} close={close} />
      </Modal>
    );
  const address = new URL("./", document.baseURI);
  if (host) address.hash = host.state.link;
  async function copy() {
    try {
      await navigator.clipboard.writeText(address.href);
      notify(t("Copied the link. Send it to the people you want to join."));
    } catch {
      link.current?.select();
      notify(
        t("Copy the selected link with {key}.", { key: keyNames("Ctrl + C") }),
        "hint",
      );
    }
  }
  return (
    <Modal title={t("Code together")} close={close}>
      {host && (
        <>
          <p>
            {t(
              "Send this link privately. Everyone who has it can ask to join, and you decide.",
            )}
          </p>
          <div className="together-link">
            <input
              ref={link}
              readOnly
              dir="ltr"
              aria-label={t("Link to join")}
              value={address.href}
              onFocus={(e) => e.target.select()}
            />
            <button className="primary" data-focus onClick={() => void copy()}>
              <Copy />
              {t("Copy link")}
            </button>
          </div>
          {!state.connected && (
            <p className={slow ? "error" : "together-wait"} role="status">
              {slow
                ? t(
                    "The relay can’t be reached, so nobody can join now. Clover Notebook keeps trying.",
                  )
                : t("Connecting…")}
            </p>
          )}
        </>
      )}
      <ul className="together-people" aria-label={t("People")}>
        {state.members.map((member) => (
          <Person
            key={member.id}
            member={member}
            me={session.me}
            goTo={member.id === session.me ? undefined : goTo(member)}
            changeRole={
              host && member.id
                ? (role) => host.changeRole(member.id, role)
                : undefined
            }
            remove={
              host && member.id ? () => host.remove(member.id) : undefined
            }
          />
        ))}
      </ul>
      {host && state.members.length === 1 && (
        <p className="together-wait">
          {t("Nobody else is here yet. You will be asked when someone comes.")}
        </p>
      )}
      {host && (
        <label className="together-closed">
          <input
            type="checkbox"
            checked={host.state.closed}
            onChange={(e) => host.setClosed(e.target.checked)}
          />
          {t("Let nobody else ask to join")}
        </label>
      )}
      <p className="together-note">
        <LockKeyhole />
        <span>
          {host
            ? t(
                "Files, folders and cursors are shared. Outputs, breakpoints and settings stay with each person. Closing this page ends it for everyone.",
              )
            : t(
                "Files, folders and cursors are shared. Outputs, breakpoints and settings stay with each person.",
              )}
        </span>
      </p>
      <div className="actions">
        <button
          className={host ? "danger" : ""}
          onClick={() => {
            together.stop();
            close();
          }}
        >
          {host ? t("Stop for everyone") : t("Leave")}
        </button>
      </div>
    </Modal>
  );
}

/** Above the editor: someone wants to join. */
export function AskingBar({
  host,
  settled,
}: {
  host: NonNullable<Together["host"]>;
  settled: boolean;
}) {
  const [first] = host.state.asking;
  if (!first) return null;
  const { connection, name, code } = first;
  return (
    <div className="together-bar" role="group" aria-label={t("Wants to join")}>
      <span role="status">
        {rich(
          "<b>{name}</b> wants to join. Their screen should show the code <code>{code}</code>.",
          { name, code },
        )}
      </span>
      <button disabled={!settled} onClick={() => host.refuse(connection)}>
        {t("Refuse")}
      </button>
      <button
        className="border"
        disabled={!settled || host.state.members.length > mostGuests}
        onClick={() => host.letIn(connection, "view")}
      >
        <Eye />
        {t("Let in to look")}
      </button>
      <button
        className="border"
        disabled={!settled || host.state.members.length > mostGuests}
        onClick={() => host.letIn(connection, "edit")}
      >
        <Pencil />
        {t("Let in to edit")}
      </button>
    </div>
  );
}
