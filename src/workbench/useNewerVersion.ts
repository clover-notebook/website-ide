import { useEffect, useRef, useState } from "react";
import type { OpenedRepository } from "../model";
import type { Notify } from "../notice";
import type { Repository } from "../sync/github";
import { t } from "../i18n/translate.ts";

const minute = 60_000;
// GitHub allows only 60 requests an hour without an account, for everyone who
// shares the connection.
const pauses = {
  withKey: { regularly: 5 * minute, onReturn: minute },
  withoutKey: { regularly: 15 * minute, onReturn: 15 * minute },
};

// Whether the branch on GitHub has a commit that this workspace doesn't. It only
// looks and says so: the user decides when to get it.
export function useNewerVersion({
  opened,
  ready,
  hasKey,
  ask,
  notify,
}: {
  opened?: OpenedRepository;
  // Whether the keys of the user are known already.
  ready: boolean;
  hasKey: boolean;
  ask: <T>(question: (repository: Repository) => Promise<T>) => Promise<T>;
  notify: Notify;
}) {
  // The commit there, and the one here that it was compared with.
  const [newer, setNewer] = useState<{ there: string; here: string }>();
  const live = useRef({ ask, notify });
  live.current = { ask, notify };
  const asked = useRef<{ branch: string; at: number }>(undefined);
  // GitHub can briefly answer with an older commit after a new one.
  const passed = useRef(new Set<string>());
  const told = useRef<string>(undefined);

  const here = opened?.commit;
  // A sign-in that becomes known later can open what nobody could before.
  const branch = opened && [opened.id, opened.branch, hasKey].join("\n");
  useEffect(() => {
    if (!here || !branch || !ready) return;
    passed.current.add(here);
    const pause = hasKey ? pauses.withKey : pauses.withoutKey;
    let active = true;
    async function look(after: number) {
      if (document.visibilityState === "hidden") return;
      const last = asked.current;
      if (last?.branch === branch && Date.now() - last!.at < after) return;
      asked.current = { branch: branch!, at: Date.now() };
      let there: string;
      try {
        there = await live.current.ask((session) => session.newestCommit());
      } catch {
        // Nobody asked for this. Getting changes and committing explain problems.
        asked.current = undefined;
        return;
      }
      if (!active) return;
      if (passed.current.has(there)) return setNewer(undefined);
      setNewer({ there, here: here! });
      if (told.current === there) return;
      told.current = there;
      live.current.notify(
        t("GitHub has a newer version. Choose Get changes under Commit."),
        "hint",
      );
    }
    const onReturn = () => void look(pause.onReturn);
    onReturn();
    const timer = window.setInterval(
      () => void look(pause.onReturn),
      pause.regularly,
    );
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [here, branch, ready, hasKey]);

  return !!newer && newer.here === here;
}
