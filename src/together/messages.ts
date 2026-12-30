// What the host and a guest send each other, inside of the encryption. Each
// message starts with a byte for its kind.
export const kinds = {
  // JSON, one of the types below.
  note: 0,
  // A change of the files, in the form of Yjs.
  change: 1,
  // What the sender has of the files. The answer is a change with the rest.
  have: 2,
  // All files. They replace what the guest had.
  files: 3,
} as const;
export type Message =
  { kind: 0; note: Note } | { kind: 1 | 2 | 3; bytes: Uint8Array };

export type Role = "edit" | "view";
export type Member = {
  // 0 is the host.
  id: number;
  name: string;
  // One of `colorCount`.
  color: number;
  role: Role;
  // Whether the connection was lost for the moment.
  away?: boolean;
};
export const colorCount = 8;
/** Where someone's cursor is. Positions are those of Yjs, which stay right. */
export type Place = {
  file: string;
  cell?: string;
  anchor?: unknown;
  head?: unknown;
};
// While someone writes, their cursor stays at the same letter, and so do those
// of everyone else. That goes without saying, which saves most messages.
export const samePlace = (one?: Place, other?: Place) =>
  JSON.stringify(one) === JSON.stringify(other);

export type Note =
  // From a guest. `ticket` lets someone back in who was in already.
  | { type: "join"; name: string; ticket?: string }
  | { type: "place"; place?: Place }
  // From the host.
  | { type: "wait" }
  | {
      type: "welcome";
      id: number;
      name: string;
      ticket: string;
      // The guest's files are from before a lost connection and still good.
      again: boolean;
    }
  | { type: "members"; members: Member[] }
  | { type: "places"; places: { id: number; place?: Place }[] }
  | { type: "refused" }
  | { type: "removed" }
  | { type: "ended" };

const pieceSize = 192 * 1024;
// A session holds less than this. More would only be meant to fill the memory.
export const largestMessage = 40 * 1024 * 1024;

type Bytes = Uint8Array<ArrayBuffer>;

export function encode(message: Message): Bytes {
  const content =
    message.kind === kinds.note
      ? new TextEncoder().encode(JSON.stringify(message.note))
      : message.bytes;
  const bytes = new Uint8Array(1 + content.length);
  bytes[0] = message.kind;
  bytes.set(content, 1);
  return bytes;
}
/** Throws for what is no message. */
export function decode(bytes: Uint8Array): Message {
  const [kind] = bytes;
  const content = bytes.subarray(1);
  if (kind === 1 || kind === 2 || kind === 3) return { kind, bytes: content };
  if (kind !== 0) throw Error("unknown message");
  const note = JSON.parse(new TextDecoder().decode(content));
  if (typeof note?.type !== "string") throw Error("unknown note");
  return { kind, note };
}

/** Pieces small enough for the relay. Their first byte says whether more come. */
export function* pieces(bytes: Bytes): Generator<Bytes> {
  let at = 0;
  do {
    const part = bytes.subarray(at, at + pieceSize);
    at += part.length;
    const piece = new Uint8Array(1 + part.length);
    piece[0] = at < bytes.length ? 1 : 0;
    piece.set(part, 1);
    yield piece;
  } while (at < bytes.length);
}
export class Joiner {
  private parts: Uint8Array[] = [];
  private size = 0;
  largest: number;
  constructor(largest = largestMessage) {
    this.largest = largest;
  }
  /** The whole message, once its last piece is here. */
  add(piece: Uint8Array): Uint8Array | undefined {
    const part = piece.subarray(1);
    this.size += part.length;
    if (!piece.length || this.size > this.largest)
      throw Error("the message is too long");
    this.parts.push(part);
    if (piece[0]) return;
    const whole = new Uint8Array(this.size);
    let at = 0;
    for (const part of this.parts) {
      whole.set(part, at);
      at += part.length;
    }
    this.parts = [];
    this.size = 0;
    return whole;
  }
}

// A name is only what someone typed. Nothing in it may change how the text
// around it reads, such as marks that turn the writing direction around.
export const longestName = 32;
export const cleanName = (name: unknown) =>
  typeof name === "string"
    ? [
        ...name
          .normalize("NFC")
          .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Co}\p{Cn}]/gu, "")
          .replace(/\s+/g, " ")
          .trim(),
      ]
        .slice(0, longestName)
        .join("")
        .trim()
    : "";
