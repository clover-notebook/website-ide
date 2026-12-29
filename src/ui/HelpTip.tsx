import { useId, useRef, type ReactNode } from "react";
import { CircleHelp } from "lucide-react";
import { isReversed } from "./direction";
import { rem } from "./scale";
import "./helpTip.css";

// Long enough to move the pointer from the button into the text.
const patience = 200;

/**
 * A small question mark that explains a word. It opens under a mouse, and stays
 * open after a click, a tap or Enter.
 */
export function HelpTip({
  label,
  title,
  children,
}: {
  // What the button is called, as it only shows a symbol.
  label: string;
  title: string;
  children: ReactNode;
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const kept = useRef(false);
  const leaving = useRef(0);
  const stay = () => clearTimeout(leaving.current);
  const leave = () => {
    stay();
    leaving.current = window.setTimeout(() => {
      if (!kept.current) tip.current?.hidePopover();
    }, patience);
  };
  const place = () => {
    const { top, bottom, left, right } =
      button.current!.getBoundingClientRect();
    const style = tip.current!.style;
    const start = isReversed() ? innerWidth - right : left;
    const below = innerHeight - bottom >= top;
    style.top = below ? `${bottom + 6}px` : "auto";
    style.bottom = below ? "auto" : `${innerHeight - top + 6}px`;
    style.maxHeight = `${(below ? innerHeight - bottom : top) - 12}px`;
    style.insetInlineStart = `clamp(6px, ${start}px - ${rem(12)}, 100vw - ${rem(326)})`;
  };
  return (
    <>
      <button
        ref={button}
        type="button"
        className="help-button"
        aria-label={label}
        popoverTarget={id}
        // A click must not close what the mouse has just opened.
        popoverTargetAction="show"
        onClick={() => {
          stay();
          kept.current = true;
        }}
        onPointerEnter={(event) => {
          stay();
          if (event.pointerType === "mouse") tip.current?.showPopover();
        }}
        onPointerLeave={leave}
      >
        <CircleHelp />
      </button>
      <div
        ref={tip}
        id={id}
        popover="auto"
        role="group"
        aria-label={title}
        className="popover help-tip"
        onPointerEnter={stay}
        onPointerLeave={leave}
        onBeforeToggle={(event) => {
          if (event.newState === "open") place();
          else kept.current = false;
        }}
      >
        <h4>{title}</h4>
        {children}
      </div>
    </>
  );
}
