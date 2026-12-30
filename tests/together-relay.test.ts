import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Doc, Workspace } from "../src/model.ts";
import { toBase64 } from "../src/together/base64.ts";
import { SharedFiles } from "../src/together/document.ts";
import { GuestSession } from "../src/together/guest.ts";
import { HostSession } from "../src/together/host.ts";
import { readInvitation } from "../src/together/link.ts";
import { newHostKeys, type HostKeys } from "../src/together/lock.ts";
import { closing } from "../src/together/relay.ts";
import { startRelay } from "./relay.ts";

const site = "https://ide.test";
// How the desktop app calls itself.
const app = "clover-notebook://desktop";
let relay: Awaited<ReturnType<typeof startRelay>>;
// Everything that went through the relay, as it could see it.
const seen: Uint8Array[] = [];
const NodeSocket = globalThis.WebSocket;
let origin = site;

before(async () => {
  relay = await startRelay(`${site} ${app}`);
  // Browsers say by themselves which site a page is from.
  globalThis.WebSocket = class extends NodeSocket {
    constructor(address: string | URL, protocols?: string | string[]) {
      super(address, { protocols, headers: { Origin: origin } } as never);
    }
    send(data: never) {
      if (typeof data !== "string") seen.push(new Uint8Array(data));
      super.send(data);
    }
  } as typeof WebSocket;
});
after(async () => {
  globalThis.WebSocket = NodeSocket;
  await relay.stop();
});

const doc = (id: string, source: string): Doc =>
  ({ id, name: id + ".c", source }) as Doc;
const workspace = (...files: Doc[]): Workspace => ({
  name: "Team",
  files,
  tabs: [],
  active: "",
});
async function until(what: string, check: () => unknown) {
  for (let i = 0; i < 400; i++) {
    if (check()) return;
    await new Promise((done) => setTimeout(done, 20));
  }
  assert.fail("never happened: " + what);
}

/** One browser, with its workspace. */
class Person {
  now = workspace();
  session!: HostSession | GuestSession;
  edit(change: (old: Workspace) => Workspace) {
    const next = change(this.now);
    this.session.files.send(this.now, next);
    this.now = next;
  }
  write(id: string, source: string) {
    this.edit((old) => ({
      ...old,
      files: old.files.map((f) => (f.id === id ? { ...f, source } : f)),
    }));
  }
  text(id: string) {
    return this.now.files.find((f) => f.id === id)?.source;
  }
  received = () => {
    this.now = this.session.files.receive(this.now).workspace;
  };
}
class Host extends Person {
  declare session: HostSession;
  keys!: HostKeys;
  async share(start: Workspace) {
    this.keys = await newHostKeys();
    const files = new SharedFiles();
    files.send(workspace(), start);
    this.now = start;
    this.session = new HostSession(relay.address, this.keys, files, "Ada", {
      state() {},
      places() {},
      received: this.received,
    });
    await until("the host is there", () => this.session.state.connected);
    return this;
  }
  get invitation() {
    const read = readInvitation("#" + this.session.state.link);
    assert.ok(read && read !== "damaged");
    return read;
  }
  asking() {
    return this.session.state.asking;
  }
}
class Guest extends Person {
  declare session: GuestSession;
  constructor(invitation: Host["invitation"], name = "Bo") {
    super();
    this.session = new GuestSession(relay.address, invitation, name, {
      state() {},
      places() {},
      files: () => {
        this.now = this.session.files.receiveAll(this.now).workspace;
      },
      received: this.received,
    });
  }
  get ending() {
    return this.session.state.ending;
  }
}
async function join(host: Host, name = "Bo", role: "edit" | "view" = "edit") {
  const guest = new Guest(host.invitation, name);
  await until("someone asks", () => host.asking().length);
  assert.equal(guest.now.files.length, 0);
  await until("both have a code", () => guest.session.state.code);
  assert.equal(host.asking()[0].code, guest.session.state.code);
  host.session.letIn(host.asking()[0].connection, role);
  await until("the files are there", () => guest.now.files.length);
  return guest;
}
const socket = (path: string, protocols: string[]) => {
  const socket = new WebSocket(relay.address + path, protocols);
  socket.binaryType = "arraybuffer";
  const closed = new Promise<number>((done) => {
    socket.onclose = ({ code }) => done(code);
    socket.onerror = () => done(-1);
  });
  return { socket, closed };
};

test("several people write in one file at the same time", async () => {
  const host = await new Host().share(workspace(doc("a", "one\ntwo\n")));
  const bo = await join(host);
  const cy = await join(host, "Bo");
  assert.deepEqual(
    cy.session.state.members.map(({ name }) => name),
    ["Ada", "Bo", "Bo (2)"],
  );
  host.write("a", "zero\none\ntwo\n");
  bo.write("a", "one\ntwo\nthree\n");
  cy.write("a", "one\n1.5\ntwo\n");
  const all = "zero\none\n1.5\ntwo\nthree\n";
  for (const person of [host, bo, cy])
    await until("the same text", () => person.text("a") === all);
  cy.edit((old) => ({ ...old, files: [...old.files, doc("b", "new")] }));
  await until("a new file", () => bo.text("b") === "new");
  await host.session.stop();
  await until("it ended", () => bo.ending === "ended" && cy.ending === "ended");
});

test("only what changed becomes a message", async () => {
  const host = await new Host().share(workspace(doc("a", "int ;\n")));
  const guest = await join(host);
  const cursor = (person: Host | Guest, at: number) =>
    person.session.moveTo(person.session.files.place({ file: "a" }, at, at));
  cursor(host, 0);
  cursor(guest, 4);
  await until("the cursor", () => host.session.places.length);
  await new Promise((done) => setTimeout(done, 100));

  seen.length = 0;
  let text = "int ";
  for (const letter of "total") {
    text += letter;
    guest.write("a", text + ";\n");
    cursor(guest, text.length);
    await until("the letter", () => host.text("a") === text + ";\n");
    // Everyone's editor tells where it is after each change.
    cursor(host, 0);
  }
  await new Promise((done) => setTimeout(done, 100));
  assert.equal(seen.length, "total".length);
  const [{ place }] = host.session.places;
  assert.equal(host.session.files.find(place)?.head, text.length);

  cursor(guest, 0);
  await until(
    "the cursor moved",
    () => host.session.files.find(host.session.places[0].place)?.head === 0,
  );
  await host.session.stop();
});

test("the relay sees no names, code or codes", async () => {
  seen.length = 0;
  const secret = "int very_secret_name;";
  const host = await new Host().share(workspace(doc("a", secret)));
  const guest = await join(host, "Zebedee");
  guest.write("a", secret + "\nint other_secret;");
  await until("it arrived", () => host.text("a")?.includes("other_secret"));
  const all = Buffer.concat(seen).toString("latin1");
  assert.ok(all.length > 500);
  for (const word of ["secret", "Zebedee", "Ada", "members", "int "])
    assert.ok(!all.includes(word), word);
  await host.session.stop();
});

test("nobody gets in without a yes", async () => {
  const host = await new Host().share(workspace(doc("a", "x")));
  const guest = new Guest(host.invitation);
  await until("someone asks", () => host.asking().length);
  // Files are only sent afterwards.
  await new Promise((done) => setTimeout(done, 150));
  assert.equal(guest.now.files.length, 0);
  host.session.refuse(host.asking()[0].connection);
  await until("refused", () => guest.ending === "refused");
  assert.equal(guest.now.files.length, 0);

  host.session.setClosed(true);
  const late = new Guest(host.invitation);
  await until("nobody new", () => late.ending === "refused");
  assert.equal(host.asking().length, 0);
  await host.session.stop();
});

test("the last words count on a slow computer", async () => {
  const { subtle } = crypto;
  const decrypt = subtle.decrypt.bind(subtle);
  subtle.decrypt = async (...all) => {
    await new Promise((done) => setTimeout(done, 60));
    return decrypt(...all);
  };
  try {
    const host = await new Host().share(workspace(doc("a", "x")));
    const refused = new Guest(host.invitation);
    await until("someone asks", () => host.asking().length);
    host.session.refuse(host.asking()[0].connection);
    await until("refused", () => refused.ending === "refused");

    const bo = await join(host);
    host.session.remove(1);
    await until("removed", () => bo.ending === "removed");

    const cy = await join(host, "Cy");
    cy.write("a", "x and the end");
    await cy.session.stop();
    await until("the last letters", () => host.text("a") === "x and the end");
    assert.equal(host.asking().length, 0);
    await host.session.stop();
  } finally {
    subtle.decrypt = decrypt;
  }
});

test("a wrong secret or a wrong host opens nothing", async () => {
  const host = await new Host().share(workspace(doc("a", "x")));
  const guessed = new Guest({
    ...host.invitation,
    secret: crypto.getRandomValues(new Uint8Array(16)),
  });
  await new Promise((done) => setTimeout(done, 300));
  assert.equal(host.asking().length, 0);
  assert.equal(guessed.session.state.code === undefined, false);
  assert.equal(guessed.now.files.length, 0);
  void guessed.session.stop();
  // Someone else answers, as only the relay itself could arrange.
  const other = new Guest({
    ...host.invitation,
    host: new Uint8Array(16),
  });
  await until("unsafe", () => other.ending === "unsafe");
  assert.equal(host.asking().length, 0);
  await host.session.stop();
});

test("someone who may only look changes nothing", async () => {
  const host = await new Host().share(workspace(doc("a", "mine")));
  const viewer = await join(host, "Vi", "view");
  assert.equal(viewer.session.canEdit, false);
  // A changed page would send it anyway.
  viewer.write("a", "broken");
  viewer.edit((old) => ({ ...old, files: [] }));
  host.write("a", "mine too");
  await until("still gets changes", () =>
    viewer.session.files
      .receiveAll(viewer.now)
      .workspace.files.every(({ source }) => source !== "mine"),
  );
  await new Promise((done) => setTimeout(done, 200));
  assert.equal(host.text("a"), "mine too");
  // Allowed to edit from now on, with the files of the host.
  host.session.changeRole(1, "edit");
  await until("the right files", () => viewer.text("a") === "mine too");
  await until("may edit", () => viewer.session.canEdit);
  viewer.write("a", "ours");
  await until("it counts now", () => host.text("a") === "ours");
  await host.session.stop();
});

test("removed people are out, also with the same link", async () => {
  const host = await new Host().share(workspace(doc("a", "x")));
  const guest = await join(host);
  host.session.remove(1);
  await until("removed", () => guest.ending === "removed");
  host.write("a", "later");
  await new Promise((done) => setTimeout(done, 150));
  assert.equal(guest.text("a"), "x");
  const again = new Guest(host.invitation);
  await until("asks like everyone", () => host.asking().length);
  void again.session.stop();
  await host.session.stop();
});

test("work written without a connection arrives afterwards", async () => {
  const host = await new Host().share(workspace(doc("a", "one\n")));
  const guest = await join(host);
  const lose = (session: unknown) =>
    (session as { relay: { again(): void } }).relay.again();
  lose(guest.session);
  await until("noticed", () => !guest.session.state.connected);
  guest.write("a", "one\nguest\n");
  host.write("a", "host\none\n");
  const both = "host\none\nguest\n";
  await until("merged", () => guest.text("a") === both);
  await until("merged for both", () => host.text("a") === both);
  // The same when the host loses it, and with it everyone.
  lose(host.session);
  await until("noticed", () => !guest.session.state.connected);
  guest.write("a", both + "more\n");
  await until("all there", () => host.text("a") === both + "more\n");
  assert.equal(host.asking().length, 0);
  await host.session.stop();
});

test("the relay takes only the host for the host", async () => {
  const keys = await newHostKeys();
  const { room } = keys.invitation;
  const other = toBase64(crypto.getRandomValues(new Uint8Array(32)));
  const speak = "clover-together-1";
  for (const [path, protocols] of [
    [`/room/${room}`, [speak, "host." + other]],
    [`/room/${room}`, [speak, "host."]],
    [`/room/${room}`, ["something"]],
    ["/room/short", [speak]],
    ["/elsewhere", [speak]],
  ] as const)
    assert.notEqual(await socket(path, [...protocols]).closed, 1000);
  // Nobody there.
  assert.equal(await socket(`/room/${room}`, [speak]).closed, closing.noHost);
  origin = app;
  assert.equal(await socket(`/room/${room}`, [speak]).closed, closing.noHost);
  origin = "https://evil.test";
  assert.notEqual(
    await socket(`/room/${room}`, [speak, "host." + keys.token]).closed,
    closing.noHost,
  );
  origin = site;
});

test("the relay stops floods and large messages", async () => {
  const host = await new Host().share(workspace(doc("a", "x")));
  const room = `/room/${host.invitation.room}`;
  const speak = ["clover-together-1"];
  const large = socket(room, speak);
  large.socket.onopen = () => large.socket.send(new Uint8Array(300_000));
  assert.equal(await large.closed, closing.misuse);
  const text = socket(room, speak);
  text.socket.onopen = () => text.socket.send('{"close":1}');
  assert.equal(await text.closed, closing.misuse);
  const flood = socket(room, speak);
  flood.socket.onopen = () => {
    for (let i = 0; i < 400; i++) flood.socket.send(new Uint8Array(66));
  };
  assert.notEqual(await flood.closed, -1);
  const crowd = Array.from({ length: 30 }, () => socket(room, speak));
  const first = await Promise.race(crowd.map(({ closed }) => closed));
  assert.equal(first, closing.full);
  for (const { socket } of crowd) socket.close();
  // Others are not affected.
  await until("room again", async () => true);
  const guest = await join(host);
  assert.equal(guest.text("a"), "x");
  await host.session.stop();
});

test("a link to nothing says so", async () => {
  const { invitation } = await newHostKeys();
  const guest = new Guest(invitation);
  await until("nobody", () => guest.ending === "nobody");
});
