import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { Check, Square } from "lucide-react";
import {
  createSession,
  type Entry,
  type ShellSession,
} from "../../shell/session";
import type { Workspace } from "../../model";
import { plural, t } from "../../i18n/translate";
import type { WrittenFile } from "../../keepFiles";
import { prepareAlone } from "../../runtime/runAlone";
import type { Frame } from "../../runtime/protocol";
import type { Runner } from "../../runtime/useRunner";
import { Modal } from "../common";
import { Pictures, Sounds } from "../Media";
import { Plots } from "../Plot";
import { Graphics } from "../Terminal";
import "./shell.css";

function Shown({ entry }: { entry: Entry }) {
  if (entry.kind === "command")
    return (
      <span className="chunk cmd">
        <b className="mint">❯ </b>
        {entry.text}
      </span>
    );
  if (entry.kind === "text")
    return (
      <span className={"chunk " + (entry.mistake ? "shell-mistake" : "")}>
        {entry.text}
      </span>
    );
  return (
    <div className="shell-shown">
      <Plots series={entry.series} charts={entry.charts} />
      <Pictures pictures={entry.pictures} />
      <Sounds sounds={entry.sounds} />
    </div>
  );
}

/** A shell in which the programs of the workspace are commands. */
export default function Shell({
  session: current,
  workspace,
  build,
  keep,
  close,
}: {
  session: RefObject<ShellSession | undefined>;
  workspace: Workspace;
  build: Runner["buildAlone"];
  keep: (files: WrittenFile[]) => void;
  close: () => void;
}) {
  const session = (current.current ??= createSession());
  session.workspace = workspace;
  session.build = build;
  const { shell, entries, controls } = session;
  const [, draw] = useState(0);
  const [line, setLine] = useState("");
  const [frame, setFrame] = useState<Frame>();
  const field = useRef<HTMLInputElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const turn = useRef(session.past.length);

  useEffect(() => {
    let request = 0;
    // A program can print faster than anyone reads.
    session.changed = () => {
      request ||= requestAnimationFrame(() => {
        request = 0;
        draw((n) => n + 1);
      });
    };
    session.showFrame = setFrame;
    prepareAlone();
    return () => {
      cancelAnimationFrame(request);
      session.changed = () => {};
      session.showFrame = () => {};
      // Nobody could stop it any more.
      shell.interrupt();
      prepareAlone(false);
    };
  }, [session]);
  useLayoutEffect(() => {
    const node = scroll.current!;
    node.scrollTop = node.scrollHeight;
  });

  const asking = !!session.answer;
  async function enter() {
    const text = line;
    setLine("");
    if (session.answer) {
      session.print(text + "\n");
      session.reply(text);
      return;
    }
    if (shell.busy) return;
    session.command(text);
    if (!text.trim()) return;
    if (session.past.at(-1) !== text) session.past.push(text);
    turn.current = session.past.length;
    await shell.run(text);
    session.settle();
    field.current?.focus();
  }
  function complete() {
    const at = field.current!.selectionStart ?? line.length;
    const { from, names } = shell.complete(line.slice(0, at));
    if (!names.length) return;
    let common = names[0];
    for (const name of names)
      while (!name.startsWith(common)) common = common.slice(0, -1);
    if (names.length === 1 && !common.endsWith("/")) common += " ";
    if (from + common.length > at)
      setLine(line.slice(0, from) + common + line.slice(at));
    else {
      session.command(line);
      session.print(names.join("  ") + "\n");
    }
  }
  function add(word: string) {
    setLine((old) => (old && !/\s$/.test(old) ? old + " " : old) + word + " ");
    field.current?.focus();
  }
  function endInput() {
    session.reply(null);
    setLine("");
  }
  const unkept = shell.busy ? [] : shell.unkept();
  const programs = shell
    .complete("")
    .names.filter((name) => shell.isProgram(name))
    .slice(0, 8);
  return (
    <Modal wide title={t("Shell")} close={close}>
      <div className="shell">
        <div
          className="console"
          ref={scroll}
          role="log"
          onClick={() => {
            if (!getSelection()?.toString() && !frame) field.current?.focus();
          }}
        >
          {!entries.length && (
            <span className="shell-hint">
              {t("Your programs are commands here. Try help.")}
            </span>
          )}
          {entries.map((entry, i) => (
            <Fragment key={i}>
              <Shown entry={entry} />
            </Fragment>
          ))}
          {frame && <Graphics r={{ frame, controls }} />}
          <form
            className="stdin"
            hidden={shell.busy && !asking}
            onSubmit={(event) => {
              event.preventDefault();
              void enter();
            }}
          >
            <span className={asking ? "shell-asks" : "mint"}>
              {asking ? "›" : "❯"}
            </span>
            <input
              ref={field}
              data-focus
              aria-label={asking ? t("Program input") : t("Command")}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              enterKeyHint="send"
              value={line}
              onChange={(event) => setLine(event.target.value)}
              onKeyDown={(event) => {
                const { key, ctrlKey } = event;
                const past = session.past;
                if (key === "Tab" && !event.shiftKey && !asking && line)
                  complete();
                else if (
                  (key === "ArrowUp" || key === "ArrowDown") &&
                  !asking
                ) {
                  turn.current = Math.min(
                    past.length,
                    Math.max(0, turn.current + (key === "ArrowUp" ? -1 : 1)),
                  );
                  setLine(past[turn.current] ?? "");
                } else if (ctrlKey && key === "d" && asking) endInput();
                else if (ctrlKey && key === "l") session.clear();
                else if (
                  ctrlKey &&
                  key === "c" &&
                  !getSelection()?.toString()
                ) {
                  if (shell.busy) shell.interrupt();
                  else setLine("");
                } else return;
                event.preventDefault();
              }}
            />
            {asking && (
              <button
                type="button"
                title={t("Send end of file (Ctrl+D)")}
                onClick={endInput}
              >
                {"EOF"}
              </button>
            )}
          </form>
        </div>
        {!!unkept.length && (
          <div className="shell-kept" role="status">
            <span>
              {plural(
                unkept.length,
                "{count} new or changed file is only here in the shell.",
                "{count} new or changed files are only here in the shell.",
              )}{" "}
              <bdi>{unkept.map(({ name }) => name).join(", ")}</bdi>
            </span>
            <button
              className="primary"
              onClick={() => {
                keep(unkept);
                shell.forget();
              }}
            >
              <Check />
              {t("Keep in the project")}
            </button>
          </div>
        )}
        <div className="shell-keys" dir="ltr">
          {shell.busy ? (
            <button onClick={() => shell.interrupt()}>
              <Square />
              {t("Stop")}
            </button>
          ) : (
            [...programs, "|", "<", ">", "ls", "sort", "wc", "say", "help"].map(
              (word) => (
                <button key={word} onClick={() => add(word)}>
                  {word}
                </button>
              ),
            )
          )}
        </div>
      </div>
    </Modal>
  );
}
