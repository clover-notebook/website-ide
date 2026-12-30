import * as Y from "yjs";
import { Channel } from "./channel.ts";
import { SharedFiles } from "./document.ts";
import type { Invitation } from "./link.ts";
import { greetHost } from "./lock.ts";
import {
  cleanName,
  colorCount,
  kinds,
  type Member,
  type Message,
  type Note,
  type Place,
  samePlace,
} from "./messages.ts";
import { Pending } from "./pending.ts";
import { GuestConnection, type Closed } from "./relay.ts";

// The side of someone who joined. It is only connected to the host.

/** Why it is over, for good. */
export type Ending =
  | "refused"
  | "removed"
  | "ended"
  // Nobody shares anything at this link.
  | "nobody"
  | "full"
  // Something answered that is not the host.
  | "unsafe"
  | "lost"
  | "left";
export type GuestState = {
  // "joining" until the host answers at all.
  phase: "joining" | "waiting" | "in" | "over";
  ending?: Ending;
  code?: string;
  connected: boolean;
  members: Member[];
};
// How long to try after the connection was lost. The host may only have closed
// the laptop for a moment.
const patience = 3 * 60_000;
// While someone joins, the host may only be connecting again.
const firstPatience = 4000;

export class GuestSession {
  readonly isHost = false;
  me = -1;
  files = new SharedFiles();
  private relay: GuestConnection;
  private channel?: Channel;
  private phase: GuestState["phase"] = "joining";
  private ending?: Ending;
  private code?: string;
  private connected = false;
  private members: Member[] = [];
  private ticket?: string;
  private lostAt: number | undefined = Date.now();
  private at = new Map<number, Place>();
  private place?: Place;
  private changes: Pending;
  private invitation: Invitation;
  private name: string;
  private on: {
    state: () => void;
    // All files are here, for the first time or again.
    files: () => void;
    received: () => void;
    places: () => void;
  };

  constructor(
    address: string,
    invitation: Invitation,
    name: string,
    on: GuestSession["on"],
  ) {
    this.invitation = invitation;
    this.name = name;
    this.on = on;
    this.changes = new Pending((bytes) => this.send({ kind: 1, bytes }));
    this.files.doc.on("update", this.onUpdate);
    this.relay = new GuestConnection(address, invitation.room, {
      open: () => void this.greet(),
      message: (bytes) => this.onBytes(bytes),
      close: (reason) => this.onClose(reason),
    });
  }

  get state(): GuestState {
    const { phase, ending, code, connected, members } = this;
    return { phase, ending, code, connected, members };
  }
  get canEdit() {
    return this.members.find(({ id }) => id === this.me)?.role === "edit";
  }
  get places() {
    return [...this.at].map(([id, place]) => ({ id, place }));
  }

  // Answers to the greeting that is under way.
  private onBytes: (bytes: Uint8Array<ArrayBuffer>) => void = () => {};
  private attempt = 0;
  private async greet() {
    const attempt = ++this.attempt;
    let answered = false;
    const early: Uint8Array<ArrayBuffer>[] = [];
    const greeting = await greetHost(this.invitation);
    // The connection was lost and made again in the meantime.
    if (attempt !== this.attempt) return;
    const receive = async (bytes: Uint8Array<ArrayBuffer>) => {
      if (answered) return void early.push(bytes);
      answered = true;
      try {
        const lock = await greeting.finish(bytes);
        if (this.onBytes !== receive) return;
        const channel = new Channel(lock, {
          send: (bytes) => this.relay.send(bytes),
          message: (message) => this.onMessage(message),
          broken: () => this.relay.again(),
        });
        this.channel = channel;
        this.code = lock.code;
        this.onBytes = (bytes) => channel.receive(bytes);
        const { name, ticket } = this;
        this.send({ kind: 0, note: { type: "join", name, ticket } });
        for (const bytes of early) channel.receive(bytes);
      } catch {
        this.end("unsafe");
      }
    };
    this.onBytes = receive;
    this.relay.send(greeting.greeting);
  }

  private send(message: Message) {
    void this.channel?.send(message);
  }

  private onMessage(message: Message) {
    this.relay.settled();
    if (message.kind === kinds.note) return this.onNote(message.note);
    if (message.kind === kinds.files) {
      this.replaceFiles(message.bytes);
      this.connect();
      return this.on.files();
    }
    if (message.kind === kinds.have) {
      this.changes.clear();
      const missing = Y.encodeStateAsUpdate(this.files.doc, message.bytes);
      this.send({ kind: kinds.change, bytes: missing });
      return this.connect();
    }
    Y.applyUpdate(this.files.doc, message.bytes, this);
    this.on.received();
  }
  private connect() {
    this.connected = true;
    this.lostAt = undefined;
    this.send({ kind: 0, note: { type: "place", place: this.place } });
    this.on.state();
  }
  private replaceFiles(bytes: Uint8Array) {
    this.changes.clear();
    this.files.doc.off("update", this.onUpdate);
    this.files.doc.destroy();
    const doc = new Y.Doc();
    this.files = new SharedFiles(doc);
    Y.applyUpdate(doc, bytes, this);
    doc.on("update", this.onUpdate);
  }
  private onUpdate = (bytes: Uint8Array, origin: unknown) => {
    // Without a connection, the next greeting finds out what is missing.
    if (origin !== this && this.connected) this.changes.add(bytes);
  };

  private onNote(note: Note) {
    if (note.type === "wait") {
      this.phase = "waiting";
      this.lostAt = undefined;
    } else if (note.type === "welcome") {
      this.phase = "in";
      this.me = Number(note.id);
      this.name = cleanName(note.name) || this.name;
      this.ticket = String(note.ticket);
      if (note.again)
        this.send({
          kind: kinds.have,
          bytes: Y.encodeStateVector(this.files.doc),
        });
    } else if (note.type === "members") {
      this.members = readMembers(note.members);
      const here = new Set(this.members.map(({ id }) => id));
      for (const id of this.at.keys()) if (!here.has(id)) this.at.delete(id);
      this.on.places();
    } else if (note.type === "places") {
      for (const { id, place } of note.places)
        if (place) this.at.set(id, place);
        else this.at.delete(id);
      return this.on.places();
    } else if (
      note.type === "refused" ||
      note.type === "removed" ||
      note.type === "ended"
    )
      return this.end(note.type);
    this.on.state();
  }

  private async onClose(reason: Closed) {
    // The last messages say why it was closed, such as that someone was
    // removed, and may still wait to be decrypted.
    await this.channel?.settled();
    this.connected = false;
    this.channel?.close();
    this.channel = undefined;
    this.onBytes = () => {};
    this.attempt++;
    this.changes.clear();
    this.at.clear();
    this.on.places();
    if (this.phase === "over") return false;
    if (reason === "full") this.end("full");
    this.lostAt ??= Date.now();
    const waited = Date.now() - this.lostAt;
    if (this.phase !== "in" && waited > firstPatience)
      this.end(reason === "noHost" ? "nobody" : "lost");
    else if (waited > patience) this.end("lost");
    // Someone who waits has to ask again.
    if (this.phase === "waiting") this.phase = "joining";
    this.on.state();
    return (this.phase as string) !== "over";
  }

  moveTo(place?: Place) {
    if (samePlace(place, this.place)) return;
    this.place = place;
    if (!this.connected) return;
    // A position in letters that the others don't have yet means nothing.
    this.changes.flush();
    this.send({ kind: 0, note: { type: "place", place } });
  }
  private end(ending: Ending) {
    if (this.phase === "over") return;
    this.phase = "over";
    this.ending = ending;
    this.connected = false;
    this.at.clear();
    this.on.places();
    this.on.state();
    this.relay?.stop();
  }
  async stop() {
    // The last letters still have to go.
    this.changes.flush();
    await this.channel?.send({ kind: 0, note: { type: "place" } });
    this.end("left");
  }
}

function readMembers(members: unknown): Member[] {
  if (!Array.isArray(members)) return [];
  return members.slice(0, 50).flatMap((member) => {
    const name = cleanName(member?.name);
    if (!name || !Number.isInteger(member.id)) return [];
    return {
      id: member.id,
      name,
      color: Math.abs(Number(member.color) | 0) % colorCount,
      role: member.role === "view" ? "view" : "edit",
      ...(member.away === true && { away: true }),
    };
  });
}
