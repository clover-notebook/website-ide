// Reads what clover_cells.c writes between the output of a program.
const start = "\x1b]";
const end = "\x07";
// The largest picture, as base64, is far below this.
const longest = 128 * 1024 * 1024;

export type Message = { name: string; values: string[] };

/** Divides a stream into the program's own text and the messages in it. */
export function messageReader(
  token: string,
  onText: (text: string) => void,
  onMessage: (message: Message) => void,
) {
  const opening = `${start}${token};`;
  // Parts of a message that is not complete yet. Joining them only once keeps a
  // large picture quick.
  let parts: string[] = [];
  let size = 0;
  let inside = false;
  let rest = "";

  function read(text: string) {
    while (text) {
      if (inside) {
        const at = text.indexOf(end);
        if (at < 0) {
          parts.push(text);
          size += text.length;
          if (size > longest) throw Error("The program sent too much at once.");
          return;
        }
        parts.push(text.slice(0, at));
        const [name, ...values] = parts.join("").split(";");
        parts = [];
        size = 0;
        inside = false;
        onMessage({ name, values });
        text = text.slice(at + 1);
        continue;
      }
      const at = text.indexOf(opening);
      if (at >= 0) {
        if (at) onText(text.slice(0, at));
        inside = true;
        text = text.slice(at + opening.length);
        continue;
      }
      // The start of a message can be cut in two.
      let kept = Math.min(opening.length - 1, text.length);
      while (kept && !opening.startsWith(text.slice(-kept))) kept--;
      if (text.length > kept) onText(text.slice(0, text.length - kept));
      rest = text.slice(text.length - kept);
      return;
    }
  }
  return {
    read(text: string) {
      const all = rest + text;
      rest = "";
      read(all);
    },
    end() {
      if (rest) onText(rest);
      rest = "";
    },
  };
}

/** A text that can be NULL in C, which is undefined here. */
export const textValue = (value = "-") =>
  value === "-" ? undefined : Buffer.from(value, "hex").toString();
/** Copied, so that it starts where numbers of 8 bytes can start. */
export function bytesValue(value = "") {
  const bytes = Buffer.from(value, "base64");
  // An address of 0 would be NULL.
  const memory = new Uint8Array(bytes.length + 8);
  memory.set(bytes, 8);
  return memory.buffer;
}
