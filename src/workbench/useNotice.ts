import { useEffect, useRef, useState } from "react";
import type { NoticeKind, Notify } from "../notice";

const duration = 3600;

// `greeting` shows at once, for a workspace that has just opened.
export function useNotice(greeting?: string) {
  const [notice, setNotice] = useState<
    { text: string; kind: NoticeKind } | undefined
  >(greeting ? { text: greeting, kind: "done" } : undefined);
  const timer = useRef(0);
  const dismissNotice = () => setNotice(undefined);
  const notify: Notify = (text, kind = "done") => {
    clearTimeout(timer.current);
    setNotice({ text, kind });
    timer.current = window.setTimeout(dismissNotice, duration);
  };
  useEffect(() => {
    if (greeting) notify(greeting);
    return () => clearTimeout(timer.current);
  }, []);
  return { notice, notify, dismissNotice };
}
