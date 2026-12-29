import assert from "node:assert/strict";
import test from "node:test";
import {
  newDoc,
  serialize,
  type OpenedRepository,
  type Workspace,
} from "../src/model.ts";
import { fileBytes } from "../src/contents.ts";
import { record } from "../src/history.ts";
import {
  commitChanges,
  listChanges,
  recordCommit,
} from "../src/repositories/commit.ts";
import {
  authorsNow,
  listCommits,
  pullRequestPage,
  readAuthors,
  readBothVersions,
  readCommitDetails,
} from "../src/repositories/log.ts";
import { openRepository } from "../src/repositories/open.ts";
import { pullChanges } from "../src/repositories/pull.ts";
import {
  bringBack,
  forgetAside,
  setChangesAside,
} from "../src/repositories/setAside.ts";
import { pathBefore, undoChanges } from "../src/repositories/undo.ts";
import { findRepository, noKey, Repository } from "../src/sync/github.ts";
import {
  deleteFiles,
  insertFile,
  patchDoc,
  renameFile,
} from "../src/workspace.ts";
import { FakeGitHub } from "./fakeGitHub.ts";

type Opened = Workspace & { repository: OpenedRepository };
type Files = Record<string, string | Uint8Array>;

async function start(files: Files, token?: string) {
  const github = new FakeGitHub();
  github.isPrivate = false;
  await github.edit(files, "main", { message: "First\n\nWith a reason." });
  token ??= github.token;
  const info = await findRepository(token, github.path, github.fetch);
  const session = new Repository({ token, ...info }, github.fetch, "open");
  let w = (await openRepository(session, info, [])) as Opened;
  const changes = () => listChanges(w, w.repository);
  const committed = async () =>
    new Map(
      await Promise.all(
        (await changes()).flatMap((change) => {
          const path = pathBefore(change);
          return path === undefined
            ? []
            : [
                session
                  .read(w.repository.files[path])
                  .then((bytes) => [path, bytes] as const),
              ];
        }),
      ),
    );
  const find = (name: string) => w.files.find((f) => f.name === name)!;
  return {
    github,
    session,
    find,
    committed,
    changes,
    get w() {
      return w;
    },
    change(edit: (w: Workspace) => Workspace) {
      w = edit(w) as Opened;
    },
    write(name: string, source: string) {
      w = patchDoc(w, find(name).id, (doc) => ({ ...doc, source })) as Opened;
    },
    // What the workspace would store, by path.
    texts: () =>
      Object.fromEntries(
        w.files
          .map((doc) => [doc.name, new TextDecoder().decode(fileBytes(doc))])
          .sort(([a], [b]) => (a < b ? -1 : 1)),
      ),
    async undo(...paths: string[]) {
      const chosen = (await changes()).filter(({ path }) =>
        paths.includes(path),
      );
      w = undoChanges(w, chosen, await committed()) as Opened;
    },
    async setAside() {
      w = setChangesAside(
        w,
        w.repository,
        await changes(),
        await committed(),
      ) as Opened;
    },
    async bringBack() {
      const result = await bringBack(w, w.repository, w.setAside![0]);
      w = result.apply(w) as Opened;
      return result;
    },
    async pull() {
      w = (await pullChanges(session, () => w, w.repository))!.apply(
        w,
      ) as Opened;
    },
  };
}

const files = {
  "a.c": "int a;\n",
  "b.c": "int b;\r\nint c;\r\n",
  "src/old.c": "int moved(void) { return 1; }\n",
  "gone.c": "int gone;\n",
};
// One change of every kind.
async function changed() {
  const project = await start(files);
  project.write("a.c", "int a = 1;\n");
  project.write("b.c", "int b;\n");
  project.change((w) => renameFile(w, project.find("src/old.c").id, "new.c"));
  project.change((w) => deleteFiles(w, [project.find("gone.c")]));
  project.change((w) => insertFile(w, newDoc("extra.c", "int extra;\n")));
  return project;
}

test("the changes of one file are undone, and only those", async () => {
  const project = await changed();
  const { id } = project.find("a.c");
  await project.undo("a.c");
  assert.equal(project.find("a.c").source, "int a;\n");
  assert.equal(project.find("a.c").id, id, "its tab stays");
  assert.deepEqual(
    (await project.changes()).map(({ path }) => path),
    ["b.c", "extra.c", "gone.c", "new.c"],
  );
  await project.undo("gone.c");
  await project.undo("new.c");
  await project.undo("extra.c");
  await project.undo("b.c");
  assert.deepEqual(project.texts(), files, "also with its line endings");
  assert.deepEqual(await project.changes(), []);
});

test("a file does not come back over another one", async () => {
  const project = await start({ "lib/x.c": "1\n", "main.c": "2\n" });
  project.change((w) => deleteFiles(w, [project.find("lib/x.c")]));
  project.change((w) => ({ ...w, folders: [] }));
  project.change((w) => insertFile(w, newDoc("lib", "a file\n")));
  await assert.rejects(project.undo("lib/x.c"), /can’t come back/);
  // Together it works, because the new file leaves.
  await project.undo("lib/x.c", "lib");
  assert.deepEqual(await project.changes(), []);
});

test("a notebook goes back to the last commit without looking edited", async () => {
  const cells = [{ kind: "code", source: "int a;" }];
  const project = await start({
    "n.ccnb": JSON.stringify({
      format: "clover-c-notebook",
      version: 1,
      cells,
    }),
  });
  const edit = () =>
    project.change((w) =>
      patchDoc(w, project.find("n.ccnb").id, (doc) => ({
        ...doc,
        cells: doc.cells!.map((cell) => ({ ...cell, source: "int b;" })),
      })),
    );
  edit();
  assert.equal((await project.changes()).length, 1);
  await project.undo("n.ccnb");
  assert.deepEqual(await project.changes(), []);
  edit();
  await project.setAside();
  assert.deepEqual(await project.changes(), []);
  await project.bringBack();
  assert.match(serialize(project.find("n.ccnb"), false), /int b;/);
});

test("History keeps what was undone", async () => {
  const project = await changed();
  const before = project.w.files;
  await project.undo("a.c");
  const [step, earlier] = record([], before, project.w.files, {
    kind: "undone",
  });
  assert.equal(step.kind, "undone");
  assert.equal(earlier.file.source, "int a = 1;\n");
});

test("changes are set aside and come back as they were", async () => {
  const project = await changed();
  const edited = project.texts();
  const list = (await project.changes()).map(({ path, kind }) => [path, kind]);
  await project.setAside();
  assert.deepEqual(project.texts(), files);
  assert.deepEqual(await project.changes(), []);
  assert.equal(project.w.setAside!.length, 1);
  const { clashes } = await project.bringBack();
  assert.equal(clashes, false);
  assert.deepEqual(project.texts(), edited);
  assert.deepEqual(
    (await project.changes()).map(({ path, kind }) => [path, kind]),
    list,
  );
  assert.equal(project.w.setAside, undefined);
});

test("changes come back on top of newer commits", async () => {
  const text = (...lines: string[]) => lines.join("\n") + "\n";
  const project = await start({ "a.c": text("1", "2", "3", "4", "5") });
  project.write("a.c", text("1", "2", "3", "4", "mine"));
  await project.setAside();
  await project.github.edit({ "a.c": text("theirs", "2", "3", "4", "5") });
  await project.pull();
  await project.bringBack();
  assert.equal(
    project.find("a.c").source,
    text("theirs", "2", "3", "4", "mine"),
  );
});

test("nothing is lost where the same line changed", async () => {
  const project = await start({ "a.c": "1\n", "p.png": Uint8Array.of(0, 1) });
  project.write("a.c", "aside\n");
  project.change((w) =>
    patchDoc(w, project.find("p.png").id, (doc) => ({
      ...doc,
      bytes: Uint8Array.of(0, 2),
    })),
  );
  await project.setAside();
  project.write("a.c", "now\n");
  project.change((w) =>
    patchDoc(w, project.find("p.png").id, (doc) => ({
      ...doc,
      bytes: Uint8Array.of(0, 3),
    })),
  );
  const { clashes, conflicts } = await project.bringBack();
  assert.ok(clashes);
  assert.match(
    project.find("a.c").source,
    /^<<<.*\nnow\n=== *.*set aside\naside\n>>>/m,
  );
  assert.deepEqual(conflicts, [{ path: "p.png", copy: "p-aside.png" }]);
  assert.equal(project.w.setAside!.length, 1, "kept until the user deletes it");
  await assert.rejects(project.bringBack(), /conflicts/);
  assert.equal(
    forgetAside(project.w, project.w.setAside![0].id).setAside,
    undefined,
  );
});

test("earlier commits, of everything or of one file", async () => {
  for (const token of [undefined, noKey]) {
    const project = await start({ "a.c": "1\n", "b.c": "1\n" }, token);
    const { github, session } = project;
    for (let i = 2; i < 40; i++)
      await github.edit({ "b.c": `${i}\n` }, "main", { message: `B${i}` });
    await github.edit({ "a.c": "2\n", "b.c": null, "c.c": "" }, "main", {
      message: "Change a",
      author: "Grace",
    });
    const commit = github.head!;
    const first = await listCommits(session, { commit });
    assert.equal(first.commits.length, 30);
    assert.ok(first.more);
    const { title, author } = first.commits[0];
    assert.deepEqual([title, author], ["Change a", "Grace"]);
    const second = await listCommits(session, { commit, page: 2 });
    assert.equal(second.more, false);
    assert.equal(second.commits.at(-1)!.description, "With a reason.");

    const ofA = await listCommits(session, { commit, path: "a.c" });
    assert.deepEqual(
      ofA.commits.map(({ title }) => title),
      ["Change a", "First"],
    );
    const details = await readCommitDetails(session, commit);
    assert.deepEqual(
      details.files.map(({ path, kind }) => [path, kind]),
      [
        ["a.c", "changed"],
        ["b.c", "deleted"],
        ["c.c", "added"],
      ],
    );
    const versions = await Promise.all(
      details.files.map((file) => readBothVersions(session, details, file)),
    );
    assert.deepEqual(
      versions.map(({ before, after }) => [before?.source, after?.source]),
      [
        ["1\n", "2\n"],
        ["39\n", undefined],
        [undefined, ""],
      ],
    );
    const oldest = await readCommitDetails(session, ofA.commits[1].sha);
    assert.equal(oldest.parent, undefined);
    const [added] = oldest.files;
    assert.equal((await readBothVersions(session, oldest, added)).before, null);
  }
});

test("who last changed each line, also below lines that are not committed", async () => {
  const project = await start({ "a.c": "one\ntwo\nthree\n" });
  await project.github.edit({ "a.c": "one\nTWO\nthree\n" }, "main", {
    message: "Shout",
    author: "Grace",
  });
  const commit = project.github.head!;
  const authors = await readAuthors(project.session, "a.c", commit);
  assert.deepEqual(
    authors.map(({ author, title }) => [author, title]),
    [
      ["Ada Lovelace", "First"],
      ["Grace", "Shout"],
      ["Ada Lovelace", "First"],
    ],
  );
  const now = authorsNow(
    "one\nTWO\nthree\n",
    authors,
    "new\none\nTWO\nedited\n",
  );
  assert.deepEqual(
    now.map((commit) => commit?.author),
    [undefined, "Ada Lovelace", "Grace", undefined, undefined],
  );
  const anonymous = await start({ "a.c": "" }, noKey);
  await assert.rejects(
    readAuthors(anonymous.session, "a.c", commit),
    /account/,
  );
});

test("a branch has a page for its pull request, and the main one has none", () => {
  const path = "ada/engine";
  assert.equal(pullRequestPage({ path, branch: "main" }), undefined);
  assert.equal(
    pullRequestPage({ path, branch: "dev", defaultBranch: "dev" }),
    undefined,
  );
  assert.equal(
    pullRequestPage({ path, branch: "fix/a#b", defaultBranch: "main" }),
    "https://github.com/ada/engine/compare/fix/a%23b?expand=1",
  );
});

test("a commit still works after changes were set aside", async () => {
  const project = await changed();
  await project.setAside();
  project.write("a.c", "int other;\n");
  const next = await commitChanges(
    project.session,
    project.w,
    project.w.repository,
    "Other",
  );
  project.change((w) => recordCommit(w, next));
  assert.equal(project.w.setAside!.length, 1);
  assert.deepEqual(await project.changes(), []);
});
