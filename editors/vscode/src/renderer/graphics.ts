// The window of a raylib or SDL program, below its cell.
import type { Controls } from "../../../../src/runtime/protocol";
import { keyCode, paintFrame } from "../../../../src/ui/paintFrame";
import type { ControlsMessage, GraphicsMessage } from "../graphics";
import type { OutputItem, RendererContext } from "./index";

export function showGraphics(
  context: RendererContext,
  item: OutputItem,
  stops: (() => void)[],
) {
  const { id, frame } = item.json() as GraphicsMessage;
  const { width, height } = frame;
  const canvas = document.createElement("canvas");
  canvas.className = "clover-graphics";
  canvas.width = width;
  canvas.height = height;
  canvas.tabIndex = 0;
  canvas.setAttribute("aria-label", frame.title || "Graphics");
  const paper = canvas.getContext("2d")!;
  paintFrame(paper, frame);
  const listening = context.onDidReceiveMessage?.((message) => {
    const next = message as GraphicsMessage;
    if (next.id === id) paintFrame(paper, next.frame);
  });
  stops.push(() => listening?.dispose());

  const now: Controls = { x: 0, y: 0, keys: [], buttons: 0 };
  const send = (once: Pick<Controls, "typed" | "wheel"> = {}) =>
    context.postMessage?.({
      id,
      controls: { ...now, ...once },
    } satisfies ControlsMessage);
  const point = (event: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    now.x = ((event.clientX - box.left) * width) / box.width;
    now.y = ((event.clientY - box.top) * height) / box.height;
    now.buttons = event.buttons;
    send();
  };
  canvas.onpointermove = point;
  canvas.onpointerup = point;
  canvas.onpointerdown = (event) => {
    canvas.focus();
    canvas.setPointerCapture(event.pointerId);
    point(event);
  };
  canvas.oncontextmenu = (event) => event.preventDefault();
  canvas.onblur = () => {
    now.keys = [];
    now.buttons = 0;
    send();
  };
  // Shortcuts, and Tab, still belong to VS Code.
  const isOurs = (event: KeyboardEvent) =>
    event.key !== "Tab" &&
    ((!event.ctrlKey && !event.metaKey) || event.key === "Control");
  canvas.onkeydown = (event) => {
    if (!isOurs(event)) return;
    event.preventDefault();
    event.stopPropagation();
    const code = keyCode(event.key);
    if (!now.keys.includes(code)) now.keys = [...now.keys, code];
    send([...event.key].length === 1 ? { typed: event.key } : {});
  };
  canvas.onkeyup = (event) => {
    now.keys = now.keys.filter((key) => key !== keyCode(event.key));
    send();
  };
  canvas.onwheel = (event) => {
    // The notebook only scrolls while nobody uses the program.
    if (document.activeElement !== canvas) return;
    event.preventDefault();
    event.stopPropagation();
    // About 100 pixels or 3 lines make one step.
    send({ wheel: -event.deltaY / (event.deltaMode ? 3 : 100) });
  };
  return [canvas];
}
