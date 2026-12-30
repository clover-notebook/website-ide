import type { Lock } from "./lock.ts";
import { decode, encode, Joiner, pieces, type Message } from "./messages.ts";

type Bytes = Uint8Array<ArrayBuffer>;

/** Encrypted messages in both directions, one after the other. */
export class Channel {
  readonly lock: Lock;
  private sending: Promise<unknown> = Promise.resolve();
  private receiving: Promise<unknown> = Promise.resolve();
  private joiner: Joiner;
  private closed = false;
  private transmit: (bytes: Bytes) => void;
  private onMessage: (message: Message) => void;
  private onBroken: () => void;

  constructor(
    lock: Lock,
    on: {
      send: (bytes: Bytes) => void;
      message: (message: Message) => void;
      // The other side sent something that is not right. Nothing after it
      // counts.
      broken: () => void;
    },
    largest?: number,
  ) {
    this.lock = lock;
    this.transmit = on.send;
    this.onMessage = on.message;
    this.onBroken = on.broken;
    this.joiner = new Joiner(largest);
  }

  send(message: Message) {
    const bytes = encode(message);
    this.sending = this.sending.then(async () => {
      for (const piece of pieces(bytes)) {
        const sealed = await this.lock.seal(piece);
        if (!this.closed) this.transmit(sealed);
      }
    });
    return this.sending;
  }
  receive(bytes: Bytes) {
    this.receiving = this.receiving.then(async () => {
      if (this.closed) return;
      try {
        const whole = this.joiner.add(await this.lock.open(bytes));
        if (whole && !this.closed) this.onMessage(decode(whole));
      } catch {
        if (this.closed) return;
        this.close();
        this.onBroken();
      }
    });
  }
  /** When everything that came so far was read. */
  async settled() {
    await this.receiving;
  }
  /** From now on, messages can have this many bytes. */
  allow(largest: number) {
    this.joiner.largest = largest;
  }
  close() {
    this.closed = true;
  }
}
