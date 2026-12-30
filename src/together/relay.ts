// The connection to the relay, helper/together/relay.js. It comes back by
// itself after a pause in the network. What goes through it is encrypted
// already.

type Bytes = Uint8Array<ArrayBuffer>;
const protocol = "clover-together-1";
// What the relay says when it closes a connection.
export const closing = {
  noHost: 4404,
  removed: 4403,
  full: 4429,
  misuse: 4400,
  replaced: 4409,
};
export type Closed = keyof typeof closing | "lost";

const heartbeat = 20_000;
const silence = 10_000;
const slowest = 15_000;
// Someone who has just clicked on a link wants to know soon.
const slowestAtFirst = 1500;
const firstAttempts = 6;

class Connection {
  private socket?: WebSocket;
  private timer?: ReturnType<typeof setTimeout>;
  private beat?: ReturnType<typeof setInterval>;
  private attempts = 0;
  private reached = false;
  private drop = () => {};
  private stopped = false;
  private ending = false;
  private address: string;
  private protocols: string[];
  private onOpen: () => void;
  private onMessage: (data: ArrayBuffer | string) => void;
  // Answers whether to connect again.
  private onClose: (reason: Closed) => boolean | Promise<boolean>;

  constructor(
    address: string,
    room: string,
    token: string | undefined,
    on: {
      open: () => void;
      message: (data: ArrayBuffer | string) => void;
      close: (reason: Closed) => boolean | Promise<boolean>;
    },
  ) {
    this.address = `${address.replace(/\/$/, "")}/room/${room}`;
    this.protocols = token ? [protocol, "host." + token] : [protocol];
    this.onOpen = on.open;
    this.onMessage = on.message;
    this.onClose = on.close;
    globalThis.addEventListener?.("online", this.hurry);
    this.connect();
  }
  private hurry = () => {
    if (!this.socket && !this.ending && !this.stopped) this.connect();
  };

  private connect() {
    clearTimeout(this.timer);
    const socket = new WebSocket(this.address, this.protocols);
    this.socket = socket;
    socket.binaryType = "arraybuffer";
    let answered = true;
    let quiet: ReturnType<typeof setTimeout> | undefined;
    const lost = () => void ended(0);
    this.drop = lost;
    const ended = async (code: number) => {
      if (this.socket !== socket) return;
      this.socket = undefined;
      clearInterval(this.beat);
      clearTimeout(quiet);
      socket.close();
      const known = Object.entries(closing).find(([, value]) => value === code);
      const reason = (known?.[0] ?? "lost") as Closed;
      this.ending = true;
      const again = !this.stopped && (await this.onClose(reason));
      this.ending = false;
      if (this.stopped || !again) return this.stop();
      const longest =
        this.reached || this.attempts >= firstAttempts
          ? slowest
          : slowestAtFirst;
      const wait = Math.min(longest, 500 * 2 ** this.attempts++);
      this.timer = setTimeout(this.hurry, wait * (0.7 + Math.random() * 0.6));
    };
    socket.onopen = () => {
      this.beat = setInterval(() => {
        // A sleeping computer does not notice that the connection is gone.
        if (!answered) return;
        answered = false;
        socket.send("ping");
        quiet = setTimeout(lost, silence);
      }, heartbeat);
      this.onOpen();
    };
    socket.onmessage = ({ data }) => {
      answered = true;
      clearTimeout(quiet);
      if (data !== "pong") this.onMessage(data);
    };
    socket.onclose = ({ code }) => void ended(code);
  }

  /** The other side is really there, so the next pause starts short again. */
  settled() {
    this.attempts = 0;
    this.reached = true;
  }
  send(data: Bytes | string) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(data);
  }
  /** Drops the connection and makes a new one. */
  again() {
    this.drop();
  }
  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    clearInterval(this.beat);
    globalThis.removeEventListener?.("online", this.hurry);
    this.socket?.close();
  }
}

export class GuestConnection extends Connection {
  constructor(
    address: string,
    room: string,
    on: {
      open: () => void;
      message: (bytes: Bytes) => void;
      close: (reason: Closed) => Promise<boolean>;
    },
  ) {
    super(address, room, undefined, {
      ...on,
      message: (data) => {
        if (typeof data !== "string") on.message(new Uint8Array(data));
      },
    });
  }
}

const mostAtOnce = 1024 * 1024;

export class HostConnection extends Connection {
  private waiting: { guest: number; bytes: Bytes }[] = [];
  private flushing = false;

  constructor(
    address: string,
    room: string,
    token: string,
    on: {
      open: () => void;
      joined: (guest: number) => void;
      left: (guest: number) => void;
      message: (guest: number, bytes: Bytes) => void;
      close: (reason: Closed) => boolean;
    },
  ) {
    super(address, room, token, {
      ...on,
      message(data) {
        if (typeof data === "string") {
          const { joined, left } = JSON.parse(data);
          if (typeof joined === "number") on.joined(joined);
          if (typeof left === "number") on.left(left);
        } else if (data.byteLength >= 4)
          on.message(new DataView(data).getUint32(0), new Uint8Array(data, 4));
      },
    });
  }

  // What is sent in the same moment goes to the relay as one message.
  sendTo(guest: number, bytes: Bytes) {
    this.waiting.push({ guest, bytes });
    if (this.flushing) return;
    this.flushing = true;
    setTimeout(() => this.flush());
  }
  private flush() {
    this.flushing = false;
    const { waiting } = this;
    this.waiting = [];
    while (waiting.length) {
      let size = 0;
      let count = 0;
      while (
        count < waiting.length &&
        (!count || size + waiting[count].bytes.length < mostAtOnce)
      )
        size += 8 + waiting[count++].bytes.length;
      const message = new Uint8Array(size);
      const view = new DataView(message.buffer);
      let at = 0;
      for (const { guest, bytes } of waiting.splice(0, count)) {
        view.setUint32(at, guest);
        view.setUint32(at + 4, bytes.length);
        message.set(bytes, at + 8);
        at += 8 + bytes.length;
      }
      this.send(message);
    }
  }
  close(guest: number) {
    // After what was sent to it before.
    this.flush();
    this.send(JSON.stringify({ close: guest }));
  }
}
