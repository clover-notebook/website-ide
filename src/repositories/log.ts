import { docFromBytes } from "../contents.ts";
import { matchItems } from "../matchItems.ts";
import type { Doc } from "../model.ts";
import { GitHubError, noKey, type Repository } from "../sync/github.ts";
import type { Change } from "./commit.ts";
import { t } from "../i18n/translate.ts";

// What happened in a repository before: its commits, what each of them changed,
// and who wrote a line.

export type Commit = {
  sha: string;
  title: string;
  description: string;
  author: string;
  when: number;
  // The profile picture of the author, if GitHub knows who it is.
  picture?: string;
};
const pageSize = 30;

type FoundCommit = {
  sha: string;
  commit: { message: string; author: { name: string; date: string } | null };
  author: { avatar_url?: string } | null;
};
function readCommit({ sha, commit, author }: FoundCommit): Commit {
  const [title, ...rest] = commit.message.split("\n");
  return {
    sha,
    title,
    description: rest.join("\n").trim(),
    author: commit.author?.name ?? "",
    when: Date.parse(commit.author?.date ?? "") || 0,
    picture: author?.avatar_url || undefined,
  };
}

// The commits that led to `commit`, newest first. With a path, only those that
// changed this file.
export async function listCommits(
  repository: Repository,
  { commit, path, page = 1 }: { commit: string; path?: string; page?: number },
) {
  const search = new URLSearchParams({
    sha: commit,
    ...(path && { path }),
    per_page: String(pageSize),
    page: String(page),
  });
  const found: FoundCommit[] = await repository.ask("commits?" + search);
  return { commits: found.map(readCommit), more: found.length === pageSize };
}

const kinds: Record<string, Change["kind"]> = {
  added: "added",
  copied: "added",
  removed: "deleted",
  renamed: "renamed",
};
export type CommitDetails = Commit & {
  // Missing for the first commit of all.
  parent?: string;
  files: Pick<Change, "path" | "kind" | "from">[];
};

// GitHub names up to 300 files in one answer, which is enough to look at.
export async function readCommitDetails(
  repository: Repository,
  sha: string,
): Promise<CommitDetails> {
  const found: FoundCommit & {
    parents: { sha: string }[];
    files?: { filename: string; status: string; previous_filename?: string }[];
  } = await repository.ask("commits/" + sha);
  return {
    ...readCommit(found),
    parent: found.parents[0]?.sha,
    files: (found.files ?? []).map(
      ({ filename: path, status, previous_filename }) => {
        const kind = kinds[status] ?? "changed";
        return {
          path,
          kind,
          from: kind === "renamed" ? previous_filename : undefined,
        };
      },
    ),
  };
}

// A file before and after a commit. One of the two is null if the commit added
// or deleted it.
export async function readBothVersions(
  repository: Repository,
  { sha, parent }: Pick<CommitDetails, "sha" | "parent">,
  { path, kind, from }: CommitDetails["files"][number],
): Promise<{ before: Doc | null; after: Doc | null }> {
  const read = async (name: string, commit: string) =>
    docFromBytes(name, await repository.readAt(name, commit));
  const [before, after] = await Promise.all([
    kind === "added" || !parent ? null : read(from ?? path, parent),
    kind === "deleted" ? null : read(path, sha),
  ]);
  return { before, after };
}

const authorsQuery = `query ($owner: String!, $name: String!, $commit: String!, $path: String!) {
  repository(owner: $owner, name: $name) {
    object(expression: $commit) {
      ... on Commit {
        blame(path: $path) {
          ranges {
            startingLine
            endingLine
            commit { oid message committedDate author { name avatarUrl } }
          }
        }
      }
    }
  }
}`;

// The commit that last changed each line of a file, from the first line on.
export async function readAuthors(
  repository: Repository,
  path: string,
  commit: string,
): Promise<Commit[]> {
  if (repository.connection.token === noKey)
    throw new GitHubError(
      "key",
      t(
        "GitHub only says who changed a line to people with an account. Connect yours first.",
      ),
    );
  const { object } = await repository.query(authorsQuery, { path, commit });
  const lines: Commit[] = [];
  for (const { startingLine, endingLine, commit } of object?.blame?.ranges ??
    []) {
    const info = readCommit({
      sha: commit.oid,
      commit: {
        message: commit.message,
        author: {
          name: commit.author?.name ?? "",
          date: commit.committedDate,
        },
      },
      author: { avatar_url: commit.author?.avatarUrl },
    });
    for (let line = startingLine; line <= endingLine; line++)
      lines[line - 1] = info;
  }
  return lines;
}

// The same for the text as it is now. Lines that are not committed have none.
export function authorsNow(
  committed: string,
  authors: Commit[],
  current: string,
) {
  const lines = current.split("\n");
  const result = new Array<Commit | undefined>(lines.length).fill(undefined);
  matchItems(committed.split("\n"), lines).forEach((now, before) => {
    if (now >= 0) result[now] = authors[before];
  });
  return result;
}

// Where GitHub compares the branch with the main one and starts a pull request.
// Nothing for the main branch itself.
export function pullRequestPage({
  path,
  branch,
  defaultBranch,
}: {
  path: string;
  branch: string;
  defaultBranch?: string;
}) {
  const isMain = defaultBranch
    ? branch === defaultBranch
    : branch === "main" || branch === "master";
  if (isMain) return;
  const name = branch.split("/").map(encodeURIComponent).join("/");
  return `https://github.com/${path}/compare/${name}?expand=1`;
}
