import { useRef, useState } from "react";
import type { Workspace } from "../../model";
import type { GuestSession } from "../../together/guest";
import type { HostSession } from "../../together/host";
import type { Invitation } from "../../together/link";
import { relayAddress } from "../../together/setup";
import { emptyWorkspace } from "../../workspace";

const nameKey = "clover.together.name";
const loadEngine = () => import("../../together/engine");

/** What the workbench does when something arrives. */
export type Bench = {
  // The files of someone else are here for the first time.
  arrive: (session: GuestSession) => void;
  // Everything came again, or only a change.
  receive: (all?: boolean) => void;
  places: () => void;
};

/**
 * Coding together. It lives above the workbench, which starts over when the
 * workspace of someone else opens.
 */
export function useTogether() {
  const [, setVersion] = useState(0);
  const show = () => setVersion((version) => version + 1);
  const session = useRef<HostSession | GuestSession>(undefined);
  const bench = useRef<Bench>(undefined);
  // Counts the attempts, so that one given up while it loads never begins.
  const attempt = useRef(0);

  async function start(name: string, workspace: () => Workspace) {
    const mine = ++attempt.current;
    const { HostSession, SharedFiles, newHostKeys } = await loadEngine();
    const keys = await newHostKeys();
    if (mine !== attempt.current || session.current) return;
    const files = new SharedFiles();
    files.send(emptyWorkspace(""), workspace());
    session.current = new HostSession(relayAddress!, keys, files, name, {
      state: show,
      received: () => bench.current?.receive(),
      places: () => bench.current?.places(),
    });
    show();
  }

  async function join(name: string, invitation: Invitation) {
    const mine = ++attempt.current;
    const { GuestSession } = await loadEngine();
    if (mine !== attempt.current || session.current) return;
    let arrived = false;
    const joined = new GuestSession(relayAddress!, invitation, name, {
      state: show,
      files() {
        if (arrived) return bench.current?.receive(true);
        arrived = true;
        bench.current?.arrive(joined);
      },
      // Until the workbench of the visit is there, the session keeps it.
      received: () => bench.current?.receive(),
      places: () => bench.current?.places(),
    });
    session.current = joined;
    show();
  }

  /** Ends it for good. A guest can still look at the files afterwards. */
  function stop() {
    attempt.current++;
    const ending = session.current;
    if (ending?.isHost) session.current = undefined;
    void ending?.stop();
    show();
  }
  function forget() {
    stop();
    session.current = undefined;
    show();
  }

  const { current } = session;
  return {
    available: !!relayAddress,
    host: current?.isHost ? current : undefined,
    guest: current?.isHost === false ? current : undefined,
    session,
    bench,
    start,
    join,
    stop,
    forget,
  };
}
export type Together = ReturnType<typeof useTogether>;

/** The name that someone used the last time. */
export function savedName() {
  try {
    return localStorage.getItem(nameKey) ?? "";
  } catch {
    return "";
  }
}
export function saveName(name: string) {
  try {
    localStorage.setItem(nameKey, name);
  } catch {
    // It only saves typing it again.
  }
}
