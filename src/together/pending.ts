import * as Y from "yjs";

const pause = 50;

/** Joins the changes of a moment, so that not every letter is a message. */
export class Pending {
  private changes: Uint8Array[] = [];
  private timer?: ReturnType<typeof setTimeout>;
  private send: (bytes: Uint8Array) => void;
  constructor(send: (bytes: Uint8Array) => void) {
    this.send = send;
  }
  add(change: Uint8Array) {
    this.changes.push(change);
    this.timer ??= setTimeout(() => this.flush(), pause);
  }
  flush() {
    const { changes } = this;
    this.clear();
    if (changes.length) this.send(Y.mergeUpdates(changes));
  }
  clear() {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.changes = [];
  }
}
