// What the window of a raylib or SDL program shows and hears. The Graphics panel
// and the VS Code extension share it.
import type { Frame } from "../runtime/protocol";
import { textFont } from "../runtime/graphics";

export function paintFrame(c: CanvasRenderingContext2D, frame: Frame) {
  let clipped = false;
  const unclip = () => {
    if (clipped) c.restore();
    clipped = false;
  };
  for (const [op, x, y, a, b, color, label] of frame.draw) {
    c.strokeStyle = c.fillStyle =
      "#" + (color >>> 0).toString(16).padStart(8, "0");
    switch (op) {
      case 0:
        c.clearRect(0, 0, frame.width, frame.height);
        c.fillRect(0, 0, frame.width, frame.height);
        break;
      case 1:
        c.beginPath();
        c.arc(x, y, Math.max(0, a), 0, Math.PI * 2);
        c.fill();
        break;
      case 2:
        c.fillRect(x, y, a, b);
        break;
      case 3:
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(a, b);
        c.stroke();
        break;
      case 4:
        c.font = textFont(a);
        c.textBaseline = "top";
        c.fillText(label, x, y);
        break;
      case 5:
        unclip();
        c.save();
        clipped = true;
        c.beginPath();
        c.rect(x, y, a, b);
        c.clip();
        break;
      case 6:
        unclip();
        break;
    }
  }
  unclip();
}

const codes: Record<string, number> = {
  ArrowDown: 264,
  ArrowLeft: 263,
  ArrowRight: 262,
  ArrowUp: 265,
  Escape: 256,
  Enter: 257,
  Backspace: 259,
  Shift: 340,
  Control: 341,
  Alt: 342,
};
/** The number that raylib gives a key. Other named keys, such as CapsLock, have
 * none. */
export const keyCode = (key: string) =>
  codes[key] ?? (key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0);
