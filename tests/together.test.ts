import assert from "node:assert/strict";
import { test } from "node:test";
import * as Y from "yjs";
import { mergeCells } from "../src/mergeCells.ts";
import type { Cell, Doc, Workspace } from "../src/model.ts";
import { SharedFiles } from "../src/together/document.ts";
import { invitationHash, readInvitation } from "../src/together/link.ts";
import { acceptGuest, greetHost, newHostKeys } from "../src/together/lock.ts";
import {
  cleanName,
  decode,
  encode,
  Joiner,
  pieces,
} from "../src/together/messages.ts";
import { sameShared } from "../src/together/shared.ts";

const workspace = (...files: Doc[]): Workspace => ({
  name: "Work",
  files,
  tabs: [],
  active: "",
});
const doc = (id: string, source = "", name = id + ".c") =>
  ({ id, name, source }) as Doc;
const code = (id: string, source = id): Cell =>
  ({ id, kind: "code", source }) as Cell;
const notebook = (...cells: Cell[]) =>
  ({
    id: "n",
    name: "n.ccnb",
    source: "",
    cells,
    executionMode: "free",
  }) as Doc;

/** Several browsers that pass on their changes only when asked to. */
class Group {
  people: { files: SharedFiles; now: Workspace }[] = [];
  constructor(count: number, start: Workspace) {
    const first = new SharedFiles();
    first.send(workspace(), start);
    this.people.push({ files: first, now: start });
    while (this.people.length < count) {
      const files = new SharedFiles();
      Y.applyUpdate(files.doc, Y.encodeStateAsUpdate(first.doc));
      this.people.push({ files, now: files.receiveAll(workspace()).workspace });
    }
  }
  edit(i: number, change: (old: Workspace) => Workspace) {
    const person = this.people[i];
    const next = change(person.now);
    person.files.send(person.now, next);
    person.now = next;
  }
  exchange() {
    for (const a of this.people)
      for (const b of this.people)
        if (a !== b)
          Y.applyUpdate(b.files.doc, Y.encodeStateAsUpdate(a.files.doc), a);
    for (const person of this.people)
      person.now = person.files.receive(person.now).workspace;
  }
  order(): string {
    this.exchange();
    const all = this.people.map(({ now }) =>
      now.files[0].cells!.map(({ id }) => id).join(" "),
    );
    assert.equal(new Set(all).size, 1, all.join(" | "));
    return all[0];
  }
}
const setCells = (change: (cells: Cell[]) => Cell[]) => (old: Workspace) => ({
  ...old,
  files: old.files.map((f) => ({ ...f, cells: change(f.cells!) })),
});

test("an invitation survives its link, and nothing else is one", async () => {
  const { invitation } = await newHostKeys();
  const hash = invitationHash(invitation);
  assert.deepEqual(readInvitation("#" + hash), invitation);
  assert.equal(readInvitation(""), undefined);
  assert.equal(readInvitation("#open=x"), undefined);
  for (const damaged of [
    hash.slice(0, -1),
    hash + "A",
    "together=",
    "together=%",
  ])
    assert.equal(readInvitation("#" + damaged), "damaged");
});

test("host and guest end up with the same keys and code", async () => {
  const keys = await newHostKeys();
  const guest = await greetHost(keys.invitation);
  const forGuest = await acceptGuest(keys, guest.greeting);
  const forHost = await guest.finish(new Uint8Array([1, ...keys.publicKey]));
  assert.match(forHost.code, /^\d{4}$/);
  assert.equal(forHost.code, forGuest.code);
  const text = new TextEncoder().encode("hello");
  const sealed = await forGuest.seal(text);
  assert.deepEqual(await forHost.open(sealed), text);
  // The keys differ for each direction, so nothing can be sent back.
  await assert.rejects(forGuest.open(sealed));
});

test("changed, repeated, reordered and dropped messages are noticed", async () => {
  const pair = async () => {
    const keys = await newHostKeys();
    const guest = await greetHost(keys.invitation);
    const host = await acceptGuest(keys, guest.greeting);
    return [
      host,
      await guest.finish(new Uint8Array([1, ...keys.publicKey])),
    ] as const;
  };
  const bytes = new Uint8Array([1, 2, 3]);
  {
    const [host, guest] = await pair();
    const sealed = await host.seal(bytes);
    sealed[0] ^= 1;
    await assert.rejects(guest.open(sealed));
  }
  {
    const [host, guest] = await pair();
    const sealed = await host.seal(bytes);
    await guest.open(sealed);
    await assert.rejects(guest.open(sealed));
  }
  {
    const [host, guest] = await pair();
    await host.seal(bytes);
    await assert.rejects(guest.open(await host.seal(bytes)));
  }
});

test("keys need the right host, secret, room and a real point", async () => {
  const keys = await newHostKeys();
  const other = await newHostKeys();
  const guest = await greetHost(keys.invitation);
  await assert.rejects(
    guest.finish(new Uint8Array([1, ...other.publicKey])),
    /someone else/,
  );
  await assert.rejects(guest.finish(new Uint8Array(3)));
  const nowhere = new Uint8Array(66).fill(7);
  nowhere[0] = 1;
  nowhere[1] = 4;
  await assert.rejects(acceptGuest(keys, nowhere));
  for (const wrong of [
    { secret: other.invitation.secret },
    { room: other.invitation.room },
  ]) {
    const stranger = await greetHost({ ...keys.invitation, ...wrong });
    const host = await acceptGuest(keys, stranger.greeting);
    const theirs = await stranger.finish(
      new Uint8Array([1, ...keys.publicKey]),
    );
    await assert.rejects(host.open(await theirs.seal(new Uint8Array([1]))));
  }
});

test("messages come out of their pieces as they went in", () => {
  const bytes = crypto.getRandomValues(new Uint8Array(60_000));
  const long = new Uint8Array(500_000).map((_, i) => bytes[i % 60_000]);
  for (const content of [new Uint8Array(), long]) {
    const joiner = new Joiner();
    const whole = [...pieces(encode({ kind: 1, bytes: content }))].flatMap(
      (piece) => joiner.add(piece) ?? [],
    );
    assert.equal(whole.length, 1);
    assert.deepEqual(decode(whole[0]), { kind: 1, bytes: content });
  }
  const small = new Joiner(1000);
  assert.throws(() => {
    for (const piece of pieces(long)) small.add(piece);
  }, /too long/);
  assert.throws(() => decode(new Uint8Array([9])));
  assert.throws(() => decode(new Uint8Array([0, 91])));
});

test("names can't disguise anything", () => {
  assert.equal(cleanName("  Ada \n Lovelace "), "Ada Lovelace");
  assert.equal(cleanName("a\u202Eb\u200Bc\u0000"), "abc");
  assert.equal(cleanName("\u200B"), "");
  assert.equal(cleanName({}), "");
  assert.equal([...cleanName("😀".repeat(50))].length, 32);
});

test("random changes of a few people lead to the same files", () => {
  let seed = 7;
  const random = (n: number) =>
    (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
  const letters = "ab\n;é😀";
  const group = new Group(3, workspace(doc("a", "int main() {}\n"), doc("b")));
  for (let round = 0; round < 60; round++) {
    for (let i = 0; i < 3; i++)
      group.edit(i, (old) => ({
        ...old,
        files: old.files.map((f) => {
          if (random(2)) return f;
          const from = random(f.source.length + 1);
          const to = Math.min(f.source.length, from + random(4));
          const added = Array.from({ length: random(4) }, () =>
            letters.charAt(random(4)),
          ).join("");
          return {
            ...f,
            source: f.source.slice(0, from) + added + f.source.slice(to),
          };
        }),
      }));
    group.exchange();
    const [first, ...rest] = group.people.map(({ now }) => now);
    for (const other of rest) assert.ok(sameShared(first, other));
  }
});

test("the changes for editors lead to the new text", () => {
  const group = new Group(2, workspace(doc("a", "one\ntwo\nthree\nfour\n")));
  const [, other] = group.people;
  group.edit(0, () => workspace(doc("a", "ONE\ntwo\n2.5\nthree\n")));
  Y.applyUpdate(
    other.files.doc,
    Y.encodeStateAsUpdate(group.people[0].files.doc),
    "other",
  );
  const before = other.now.files[0].source;
  const { workspace: next, texts } = other.files.receive(other.now);
  let text = "";
  let at = 0;
  for (const { from, to, insert } of texts.get("a")!) {
    text += before.slice(at, from) + insert;
    at = to;
  }
  assert.equal(text + before.slice(at), next.files[0].source);
});

test("cells can be added, moved and deleted at the same time", () => {
  const group = new Group(
    2,
    workspace(notebook(..."abcd".split("").map((id) => code(id)))),
  );
  group.edit(
    0,
    setCells((cells) => cells.toSpliced(1, 0, code("x"))),
  );
  group.edit(
    1,
    setCells(([a, b, c, d]) => [d, a, b, c]),
  );
  assert.equal(group.order(), "d a x b c");
  group.edit(
    0,
    setCells((cells) => cells.filter(({ id }) => id !== "b")),
  );
  group.edit(
    1,
    setCells((cells) =>
      cells.map((c) => (c.id === "c" ? { ...c, source: "changed" } : c)),
    ),
  );
  assert.equal(group.order(), "d a x c");
  assert.equal(group.people[0].now.files[0].cells![3].source, "changed");
  // Together they delete everything, and still have the same first cell.
  group.edit(
    0,
    setCells((cells) => cells.slice(0, 2)),
  );
  group.edit(
    1,
    setCells((cells) => cells.slice(2)),
  );
  assert.equal(group.order(), "n-first");
  // Many times at the same place, where no number is left between.
  for (let i = 0; i < 80; i++)
    group.edit(
      0,
      setCells((cells) => cells.toSpliced(1, 0, code("k" + i))),
    );
  assert.equal(group.order().split(" ").length, 81);
  assert.equal(group.order().split(" ")[1], "k79");
});

test("files, bytes, formats and folders arrive, but no outputs", () => {
  const picture = {
    ...doc("p", "", "img/p.png"),
    bytes: new Uint8Array([1, 2, 255]),
  };
  const windows = { ...doc("w", "a\n"), format: { eol: "\r\n" } } as Doc;
  const start: Workspace = {
    ...workspace(
      picture,
      windows,
      notebook({ ...code("a"), output: { text: "42" } } as unknown as Cell),
    ),
    folders: ["empty"],
    program: "app",
  };
  const { now } = new Group(2, start).people[1];
  assert.deepEqual(
    [...now.files.find(({ id }) => id === "p")!.bytes!],
    [1, 2, 255],
  );
  assert.deepEqual(now.files.find(({ id }) => id === "w")!.format, {
    eol: "\r\n",
  });
  assert.deepEqual(now.folders, ["empty"]);
  assert.equal(now.program, "app");
  assert.ok(!JSON.stringify(now).includes("42"));
  assert.ok(sameShared(start, { ...start, files: [...start.files] }));
});

test("two files with one name get two names", () => {
  const group = new Group(2, workspace());
  group.edit(0, () => workspace(doc("a", "1", "main.c")));
  group.edit(1, () => workspace(doc("b", "2", "MAIN.c")));
  group.exchange();
  const [host] = group.people;
  const settled = host.files.settle(host.now);
  host.files.send(host.now, settled);
  host.now = settled;
  group.exchange();
  const names = group.people.map(({ now }) =>
    now.files.map(({ name }) => name).sort(),
  );
  assert.deepEqual(names[0], names[1]);
  assert.equal(new Set(names[0].map((name) => name.toLowerCase())).size, 2);
});

test("what is no file is left out", () => {
  const files = new SharedFiles();
  const evil = new Y.Doc();
  const map = evil.getMap("files");
  const add = (id: string, entries: Record<string, unknown>) => {
    const file = new Y.Map();
    map.set(id, file);
    for (const [key, value] of Object.entries(entries)) file.set(key, value);
  };
  const text = (value = "x") => new Y.Text(value);
  add("good", { name: "good.c", text: text() });
  add("up", { name: "../up.c", text: text() });
  add("root", { name: "/etc/passwd", text: text() });
  add("number", { name: 5, text: text() });
  add("none", { name: "none.c" });
  add("wrong", { name: "wrong.c", text: "plain" });
  add("__proto__", { name: "proto.c", text: text() });
  add("constructor", { name: "constructor.c", text: text() });
  add("ending", { name: "ending.c", text: text("a\r\nb") });
  const embedded = text();
  add("embed", { name: "embed.c", text: embedded });
  embedded.insertEmbed(0, { image: "x" });
  const cells = new Y.Map();
  add("cells", { name: "cells.ccnb", cells, mode: "?", language: "js" });
  const cell = new Y.Map();
  cells.set("1", cell);
  cell.set("kind", "script");
  cell.set("text", text());
  map.set("list", new Y.Array());
  evil.getMap("folders").set("../out", true);
  evil.getMap("about").set("program", { a: 1 });
  Y.applyUpdate(files.doc, Y.encodeStateAsUpdate(evil), "guest");
  const { workspace: now } = files.receive(workspace());
  assert.deepEqual(now.files.map(({ id }) => id).sort(), ["cells", "good"]);
  const [first] = now.files.find(({ id }) => id === "cells")!.cells!;
  assert.equal(first.source, "");
  assert.equal(now.folders, undefined);
  assert.equal(now.program, undefined);
  // Places can be anything too.
  for (const anchor of [undefined, 5, {}, { type: 1 }, { item: "x" }])
    assert.doesNotThrow(() =>
      files.find({ file: "good", anchor, head: anchor }),
    );
});

test("cursors stay at their letters", () => {
  const group = new Group(2, workspace(doc("a", "hello world")));
  const place = group.people[1].files.place({ file: "a" }, 6, 10);
  group.edit(0, () => workspace(doc("a", "oh, hello world")));
  group.edit(0, () => workspace(doc("a", "oh, hello world!")));
  group.exchange();
  for (const { files } of group.people)
    assert.deepEqual(files.find(JSON.parse(JSON.stringify(place))), {
      anchor: 10,
      head: 14,
    });
});

test("an older view of the cells undoes nothing", () => {
  const [a, b, c] = [code("a"), code("b"), code("c")];
  const shown = [a, b, c];
  const newer = { ...b, source: "newer" };
  const added = code("d");
  const now = [a, newer, added, c];
  const ids = (cells: Cell[]) => cells.map(({ id }) => id).join("");
  assert.equal(ids(mergeCells(shown, [c, a, b], now)), "cabd");
  assert.equal(ids(mergeCells(shown, [a, b], now)), "abd");
  assert.equal(mergeCells(shown, [c, a, b], now)[2], newer);
  const output = { text: "1" } as unknown as Cell["output"];
  const merged = mergeCells(shown, [a, { ...b, output }, c], now);
  assert.deepEqual(merged[1], { ...newer, output });
  assert.equal(ids(mergeCells(shown, shown.with(1, b), [a, c])), "ac");
});
