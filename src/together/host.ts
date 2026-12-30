import * as Y from "yjs";
import { toBase64 } from "./base64.ts";
import { Channel } from "./channel.ts";
import type { SharedFiles } from "./document.ts";
import { invitationHash } from "./link.ts";
import { mostGuests } from "./limits.ts";
import { acceptGuest, hello, helloLength, type HostKeys } from "./lock.ts";
import {
  cleanName,
  colorCount,
  kinds,
  type Member,
  type Message,
  type Note,
  type Place,
  type Role,
  samePlace,
} from "./messages.ts";
import { Pending } from "./pending.ts";
import { HostConnection } from "./relay.ts";

// The side of the person who shares. Everyone else is only connected to this
// browser, which passes on what they do. So it alone decides who gets in, who
// may change something and who has to leave, and the relay has no say in it.

// More would only be meant to bother the host.
const mostWaiting = 5;
// Enough to ask to join. Nobody else may fill the memory of the host.
const largestBefore = 4096;
// Other people's changes are small. Whole files that they add are the largest.
const largestFromGuest = 24 * 1024 * 1024;
// How long an unfinished greeting may take.
const greetingTime = 15_000;

type Guest = Member & {
  ticket: string;
  // The number at the relay, or undefined while the connection is lost.
  connection?: number;
  channel?: Channel;
  place?: Place;
  changes: Pending;
};
export type Asking = { connection: number; name: string; code: string };
export type HostState = {
  link: string;
  connected: boolean;
  members: Member[];
  asking: Asking[];
  // Whether nobody new can ask.
  closed: boolean;
};

export class HostSession {
  readonly isHost = true;
  readonly me = 0;
  private relay: HostConnection;
  private channels = new Map<number, Channel>();
  private greeting = new Map<number, ReturnType<typeof setTimeout>>();
  private guests: Guest[] = [];
  private asking = new Map<number, { name: string; channel: Channel }>();
  private host: Member;
  private place?: Place;
  private connected = false;
  private closed = false;
  private nextId = 1;
  readonly files: SharedFiles;
  private keys: HostKeys;
  private on: {
    state: () => void;
    // Someone else changed files or moved.
    received: () => void;
    places: () => void;
  };

  constructor(
    address: string,
    keys: HostKeys,
    files: SharedFiles,
    name: string,
    on: HostSession["on"],
  ) {
    this.keys = keys;
    this.files = files;
    this.on = on;
    this.host = { id: 0, name, color: 0, role: "edit" };
    files.doc.on("update", this.onUpdate);
    this.relay = new HostConnection(address, keys.invitation.room, keys.token, {
      open: () => {
        this.connected = true;
        this.relay.settled();
        on.state();
      },
      joined: (guest) => {
        const timer = setTimeout(() => this.relay.close(guest), greetingTime);
        this.greeting.set(guest, timer);
      },
      left: (guest) => {
        const channel = this.channels.get(guest);
        if (!channel) return this.onLeft(guest);
        // The last letters may still wait to be decrypted.
        void channel.settled().then(() => this.onLeft(guest));
      },
      message: (guest, bytes) => void this.onBytes(guest, bytes),
      close: () => {
        this.connected = false;
        for (const guest of [...this.greeting.keys(), ...this.channels.keys()])
          this.onLeft(guest);
        on.state();
        return true;
      },
    });
  }

  get state(): HostState {
    return {
      link: invitationHash(this.keys.invitation),
      connected: this.connected,
      members: this.members,
      asking: [...this.asking].map(([connection, { name, channel }]) => ({
        connection,
        name,
        code: channel.lock.code,
      })),
      closed: this.closed,
    };
  }
  private get members(): Member[] {
    return [
      this.host,
      ...this.guests.map(({ id, name, color, role, connection }) => ({
        id,
        name,
        color,
        role,
        ...(connection === undefined && { away: true }),
      })),
    ];
  }
  get places() {
    return this.guests.flatMap((guest) =>
      guest.place && guest.channel
        ? [{ id: guest.id, place: guest.place }]
        : [],
    );
  }

  private async onBytes(connection: number, bytes: Uint8Array<ArrayBuffer>) {
    const channel = this.channels.get(connection);
    if (channel) return channel.receive(bytes);
    // The first message has to be a public key, and there is only one.
    const timer = this.greeting.get(connection);
    if (timer === undefined) return;
    clearTimeout(timer);
    this.greeting.delete(connection);
    if (bytes.length !== helloLength) return this.relay.close(connection);
    const lock = acceptGuest(this.keys, bytes);
    // What comes while the keys are made has to wait for them.
    const early: Uint8Array<ArrayBuffer>[] = [];
    const placeholder = {
      receive: (bytes: Uint8Array<ArrayBuffer>) => void early.push(bytes),
      close() {},
      settled: async () => {},
    } as unknown as Channel;
    this.channels.set(connection, placeholder);
    try {
      const made = new Channel(
        await lock,
        {
          send: (bytes) => this.relay.sendTo(connection, bytes),
          message: (message) => this.onMessage(connection, message),
          broken: () => this.drop(connection),
        },
        largestBefore,
      );
      if (this.channels.get(connection) !== placeholder) return;
      this.channels.set(connection, made);
      this.relay.sendTo(connection, hello(this.keys.publicKey));
      for (const bytes of early) made.receive(bytes);
    } catch {
      this.drop(connection);
    }
  }

  private onMessage(connection: number, message: Message) {
    const channel = this.channels.get(connection)!;
    const guest = this.guests.find((guest) => guest.connection === connection);
    // Everything but the request to join needs the host's yes first.
    if (!guest) {
      if (message.kind !== kinds.note || message.note.type !== "join")
        throw Error("not let in");
      if (this.asking.has(connection)) throw Error("asked twice");
      return this.onJoin(connection, channel, message.note);
    }
    if (message.kind === kinds.note) {
      if (message.note.type !== "place") throw Error("not for a guest");
      guest.place = readPlace(message.note.place);
      this.tellPlaces(guest);
      return this.on.places();
    }
    if (message.kind === kinds.have) {
      const missing = Y.encodeStateAsUpdate(this.files.doc, message.bytes);
      return void channel.send({ kind: kinds.change, bytes: missing });
    }
    // Decided here, whatever the guest's own page allows.
    if (message.kind !== kinds.change || guest.role !== "edit") return;
    Y.applyUpdate(this.files.doc, message.bytes, guest);
    this.on.received();
  }

  private onJoin(
    connection: number,
    channel: Channel,
    { name, ticket }: Note & { type: "join" },
  ) {
    const known = this.guests.find((guest) => guest.ticket === ticket);
    if (known) {
      // The old connection may not have noticed yet that it is gone.
      if (known.connection !== undefined) this.drop(known.connection);
      return this.welcome(known, connection, channel, true);
    }
    const wanted = cleanName(name);
    if (!wanted) throw Error("no name");
    if (
      this.closed ||
      this.asking.size >= mostWaiting ||
      this.guests.length >= mostGuests
    )
      return this.refuse(connection);
    this.asking.set(connection, { name: wanted, channel });
    void channel.send({ kind: kinds.note, note: { type: "wait" } });
    this.on.state();
  }

  letIn(connection: number, role: Role) {
    const asking = this.asking.get(connection);
    if (!asking) return;
    this.asking.delete(connection);
    const used = new Set([0, ...this.guests.map(({ color }) => color)]);
    const free = [...Array(colorCount).keys()].find((i) => !used.has(i));
    const id = this.nextId++;
    const guest: Guest = {
      id,
      name: this.freeName(asking.name),
      color: free ?? id % colorCount,
      role,
      ticket: toBase64(crypto.getRandomValues(new Uint8Array(16))),
      changes: new Pending((bytes) => {
        void guest.channel?.send({ kind: kinds.change, bytes });
      }),
    };
    this.guests.push(guest);
    this.welcome(guest, connection, asking.channel, false);
  }
  // Nobody can pass for someone who is here already.
  private freeName(name: string) {
    const taken = new Set(this.members.map(({ name }) => name.toLowerCase()));
    let next = name;
    for (let i = 2; taken.has(next.toLowerCase()); i++) next = `${name} (${i})`;
    return next;
  }

  private welcome(
    guest: Guest,
    connection: number,
    channel: Channel,
    again: boolean,
  ) {
    guest.connection = connection;
    guest.channel = channel;
    channel.allow(largestFromGuest);
    guest.changes.clear();
    const { id, name, ticket } = guest;
    const note: Note = { type: "welcome", id, name, ticket, again };
    void channel.send({ kind: kinds.note, note });
    this.tellMembers();
    void channel.send({
      kind: kinds.note,
      note: { type: "places", places: this.placesFor(guest) },
    });
    // Each side sends what the other one missed.
    if (again && guest.role === "edit")
      void channel.send({
        kind: kinds.have,
        bytes: Y.encodeStateVector(this.files.doc),
      });
    else this.sendFiles(guest);
  }
  private sendFiles(guest: Guest) {
    guest.changes.clear();
    void guest.channel?.send({
      kind: kinds.files,
      bytes: Y.encodeStateAsUpdate(this.files.doc),
    });
  }

  refuse(connection: number) {
    this.sayAndClose(connection, { type: "refused" });
  }
  remove(id: number) {
    const guest = this.guests.find((guest) => guest.id === id);
    if (!guest) return;
    this.guests = this.guests.filter((other) => other !== guest);
    guest.changes.clear();
    if (guest.connection !== undefined)
      this.sayAndClose(guest.connection, { type: "removed" });
    this.tellMembers();
    this.on.places();
  }
  changeRole(id: number, role: Role) {
    const guest = this.guests.find((guest) => guest.id === id);
    if (!guest || guest.role === role) return;
    guest.role = role;
    this.tellMembers();
    // What the guest wrote meanwhile was not taken. This brings back the same
    // files for both.
    this.sendFiles(guest);
  }
  setClosed(closed: boolean) {
    this.closed = closed;
    if (closed)
      for (const connection of [...this.asking.keys()]) this.refuse(connection);
    this.on.state();
  }

  private sayAndClose(connection: number, note: Note) {
    const channel = this.channels.get(connection);
    this.channels.delete(connection);
    this.asking.delete(connection);
    this.on.state();
    return channel?.send({ kind: kinds.note, note }).then(() => {
      channel.close();
      this.relay.close(connection);
    });
  }
  private drop(connection: number) {
    this.onLeft(connection);
    this.relay.close(connection);
  }
  private onLeft(connection: number) {
    clearTimeout(this.greeting.get(connection));
    this.greeting.delete(connection);
    this.channels.get(connection)?.close();
    this.channels.delete(connection);
    this.asking.delete(connection);
    const guest = this.guests.find((guest) => guest.connection === connection);
    if (guest) {
      guest.connection = undefined;
      guest.channel = undefined;
      guest.changes.clear();
      this.tellPlaces(guest);
      this.tellMembers();
      this.on.places();
    }
    this.on.state();
  }

  private onUpdate = (bytes: Uint8Array, origin: unknown) => {
    for (const guest of this.guests)
      if (guest !== origin && guest.channel) guest.changes.add(bytes);
  };

  private tellAll(note: Note, except?: Guest) {
    for (const guest of this.guests)
      if (guest !== except)
        void guest.channel?.send({ kind: kinds.note, note });
  }
  private tellMembers() {
    this.tellAll({ type: "members", members: this.members });
    this.on.state();
  }
  private tellPlaces({ id, place, channel }: Guest) {
    this.tellAll(
      { type: "places", places: [{ id, place: channel && place }] },
      this.guests.find((guest) => guest.id === id),
    );
  }
  private placesFor(guest: Guest) {
    return [{ id: 0, place: this.place }, ...this.places].filter(
      ({ id }) => id !== guest.id,
    );
  }
  moveTo(place?: Place) {
    if (samePlace(place, this.place)) return;
    this.place = place;
    // A position in letters that the others don't have yet means nothing.
    for (const guest of this.guests) guest.changes.flush();
    this.tellAll({ type: "places", places: [{ id: 0, place }] });
  }
  async stop() {
    this.files.doc.off("update", this.onUpdate);
    const said = [...this.channels.keys()].map((connection) =>
      this.sayAndClose(connection, { type: "ended" }),
    );
    this.guests = [];
    await Promise.all(said);
    this.relay.stop();
  }
}

// Only what is needed goes on to the others.
function readPlace(place: unknown): Place | undefined {
  if (!place || typeof place !== "object") return;
  const { file, cell, anchor, head } = place as Place;
  if (typeof file !== "string" || JSON.stringify(place).length > 1000) return;
  return {
    file,
    ...(typeof cell === "string" && { cell }),
    anchor,
    head,
  };
}
