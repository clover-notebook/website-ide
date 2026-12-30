import { useEffect, useState } from "react";

const settleTime = 700;

/**
 * Whether something has been on the page for a moment. Requests of others
 * appear by themselves, so a click that was meant for something else must not
 * agree to one.
 */
export function useSettled(shown: unknown) {
  const [settled, setSettled] = useState<unknown>(undefined);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(shown), settleTime);
    return () => clearTimeout(timer);
  }, [shown]);
  return settled === shown;
}

/** Whether `waiting` has been true for longer than most connections need. */
export function useSlow(waiting: boolean, after = 8000) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!waiting) return;
    const timer = window.setTimeout(() => setSlow(true), after);
    return () => clearTimeout(timer);
  }, [waiting, after]);
  return waiting && slow;
}
