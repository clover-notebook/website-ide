import {
  useLayoutEffect,
  useRef,
  type PointerEvent,
  type ReactNode,
} from "react";
import { X } from "lucide-react";
import type { Doc } from "../model";
import { t } from "../i18n/translate";
import { FileIcon, IconButton } from "../ui/common";
import { isReversed } from "../ui/direction";
import "./sideBySide.css";

const storageKey = "clover.first-side";
const smallest = 15;

// How much of the width the first file has, in percent.
function savedShare() {
  const share = Number(localStorage.getItem(storageKey));
  return share >= smallest && share <= 100 - smallest ? share : 50;
}

/**
 * The open file, or two of them side by side. A file keeps its editor when the
 * other one opens, closes or is clicked.
 */
export function SideBySide({
  shown,
  active,
  activate,
  close,
  children,
}: {
  // From left to right.
  shown: Doc[];
  active: string;
  activate: (doc: Doc) => void;
  close: (doc: Doc) => void;
  children: (doc: Doc) => ReactNode;
}) {
  const area = useRef<HTMLDivElement>(null);
  const two = shown.length > 1;
  const resize = (share: number) => {
    const next = Math.min(100 - smallest, Math.max(smallest, share));
    area.current!.style.setProperty("--first-side", next + "%");
    area
      .current!.querySelector('[role="separator"]')
      ?.setAttribute("aria-valuenow", String(Math.round(next)));
    try {
      localStorage.setItem(storageKey, String(next));
    } catch {}
  };
  useLayoutEffect(() => {
    if (two) resize(savedShare());
  }, [two]);
  function drag(e: PointerEvent<HTMLElement>) {
    if (e.button !== 0) return;
    e.preventDefault();
    const bar = e.currentTarget;
    bar.setPointerCapture(e.pointerId);
    const { left, right, width } = area.current!.getBoundingClientRect();
    const reversed = isReversed(area.current!);
    const move = ({ clientX }: { clientX: number }) =>
      resize(((reversed ? right - clientX : clientX - left) / width) * 100);
    bar.addEventListener("pointermove", move);
    bar.addEventListener(
      "lostpointercapture",
      () => bar.removeEventListener("pointermove", move),
      { once: true },
    );
  }
  return (
    <div ref={area} className={two ? "sides two" : "sides"}>
      {shown.map((doc, i) => {
        const use = () => {
          if (doc.id !== active) activate(doc);
        };
        return (
          <section
            // The files change places, so the key is the file.
            key={doc.id}
            className={doc.id === active ? "side-file active" : "side-file"}
            data-file={doc.id}
            aria-label={two ? doc.name : undefined}
            // Before the click or the key itself, which then finds the menus
            // and shortcuts on this file.
            onPointerDownCapture={use}
            onFocusCapture={use}
          >
            {two && (
              <header>
                <FileIcon name={doc.name} />
                <span title={doc.name}>{doc.name}</span>
                <IconButton
                  label={t("Close this side")}
                  textLabel={t("Close")}
                  onClick={() => close(doc)}
                >
                  <X />
                </IconButton>
              </header>
            )}
            {two && i === 1 && (
              <div
                role="separator"
                tabIndex={0}
                className="side-divider"
                aria-orientation="vertical"
                aria-label={t("Width of the two files")}
                aria-valuemin={smallest}
                aria-valuemax={100 - smallest}
                onPointerDown={drag}
                onDoubleClick={() => resize(50)}
                onKeyDown={(e) => {
                  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
                  e.preventDefault();
                  const wider =
                    (e.key === "ArrowRight") !== isReversed(area.current!);
                  resize(savedShare() + (wider ? 5 : -5));
                }}
              />
            )}
            {children(doc)}
          </section>
        );
      })}
    </div>
  );
}
