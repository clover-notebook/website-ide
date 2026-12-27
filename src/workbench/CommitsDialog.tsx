import { useEffect, useRef, useState } from "react";
import { ExternalLink, LoaderCircle } from "lucide-react";
import { shortDate } from "../editor/authors";
import type { Doc } from "../model";
import { basename, dirname } from "../paths";
import { comparedTexts } from "../repositories/compare";
import {
  listCommits,
  readBothVersions,
  readCommitDetails,
  type Commit,
  type CommitDetails,
} from "../repositories/log";
import { err } from "../runtime/protocol";
import { FileIcon, Modal } from "../ui/common";
import { ReadOnlyChanges } from "../ui/ReadOnlyChanges";
import { ChangeKind } from "./ChangeKind";
import type { RepositoryState } from "./useRepository";
import "./commits.css";
import { t } from "../i18n/translate";

type ChangedFile = CommitDetails["files"][number];
type Versions = { file: ChangedFile; before: Doc | null; after: Doc | null };

// The commits before this one, and what each of them changed.
export function CommitsDialog({
  repository: { opened, ask },
  path,
  start,
  take,
  close,
}: {
  repository: RepositoryState;
  // Only the commits that changed this file.
  path?: string;
  // The commit to show first, instead of the newest one.
  start?: string;
  // Puts an earlier version of a file into the workspace.
  take: (version: Doc) => void;
  close: () => void;
}) {
  // Commits can be made while the window is open. It keeps showing these.
  const [{ commit: newest, path: name }] = useState(opened!);
  const [commits, setCommits] = useState<Commit[]>([]);
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [chosen, setChosen] = useState(start);
  const [details, setDetails] = useState<CommitDetails>();
  const [versions, setVersions] = useState<Versions>();
  const [error, setError] = useState("");
  // Only the last click counts, however long each download takes.
  const request = useRef(0);
  const open = useRef(true);

  async function loadMore() {
    setLoading(true);
    try {
      const next = await ask((session) =>
        listCommits(session, { commit: newest, path, page: page + 1 }),
      );
      if (!open.current) return;
      setCommits([...commits, ...next.commits]);
      setMore(next.more);
      setPage(page + 1);
      if (!page && !start && next.commits.length)
        void show(next.commits[0].sha);
    } catch (problem) {
      if (open.current) setError(err(problem));
    } finally {
      if (open.current) setLoading(false);
    }
  }
  async function show(sha: string) {
    const id = ++request.current;
    setChosen(sha);
    setDetails(undefined);
    setVersions(undefined);
    setError("");
    try {
      const next = await ask((session) => readCommitDetails(session, sha));
      if (id !== request.current) return;
      setDetails(next);
      const file = next.files.find((file) => file.path === path);
      if (file ?? next.files[0]) await compare(next, file ?? next.files[0], id);
    } catch (problem) {
      if (id === request.current) setError(err(problem));
    }
  }
  async function compare(
    commit: CommitDetails,
    file: ChangedFile,
    id = ++request.current,
  ) {
    setError("");
    setVersions(undefined);
    try {
      const next = await ask((session) =>
        readBothVersions(session, commit, file),
      );
      if (id === request.current) setVersions({ file, ...next });
    } catch (problem) {
      if (id === request.current) setError(err(problem));
    }
  }
  useEffect(() => {
    open.current = true;
    void loadMore();
    if (start) void show(start);
    return () => {
      open.current = false;
      request.current++;
    };
  }, []);

  return (
    <Modal
      title={
        path
          ? t("Earlier commits of {name}", { name: basename(path) })
          : t("Earlier commits")
      }
      close={close}
      wide
    >
      <div className="commits">
        <div className="commits-list" role="list" aria-label={t("Commits")}>
          {commits.map(({ sha, title, author, when }) => (
            <div role="listitem" key={sha}>
              <button
                aria-current={sha === chosen || undefined}
                title={title}
                onClick={() => void show(sha)}
              >
                <b>{title}</b>
                <small>
                  <bdi>{author}</bdi> · <bdi>{shortDate(when)}</bdi>
                </small>
              </button>
            </div>
          ))}
          {loading ? (
            <p role="status">
              <LoaderCircle className="spin" /> {t("Loading…")}
            </p>
          ) : (
            more &&
            page > 0 && (
              <button className="border" onClick={() => void loadMore()}>
                {t("Show more")}
              </button>
            )
          )}
          {!loading && page > 0 && !commits.length && (
            <p>{t("No commit changed this file.")}</p>
          )}
        </div>
        <div className="commits-details">
          {details && (
            <>
              <div className="commits-title">
                <h3>{details.title}</h3>
                <p>
                  <bdi>{details.author}</bdi> ·{" "}
                  <bdi>{shortDate(details.when)}</bdi> ·{" "}
                  <a
                    href={`https://github.com/${name}/commit/${details.sha}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {details.sha.slice(0, 7)} <ExternalLink />
                  </a>
                </p>
                {details.description && <pre>{details.description}</pre>}
              </div>
              <div
                className="commit-files"
                role="list"
                aria-label={t("Changed files")}
              >
                {details.files.map((file) => (
                  <div role="listitem" key={file.path}>
                    <button
                      aria-current={
                        file.path === versions?.file.path || undefined
                      }
                      title={
                        file.from ? `${file.from} → ${file.path}` : file.path
                      }
                      onClick={() => void compare(details, file)}
                    >
                      <FileIcon name={file.path} />
                      <span>{basename(file.path)}</span>
                      <small>{dirname(file.path)}</small>
                      <ChangeKind kind={file.kind} />
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}
          {versions && <Comparison versions={versions} take={take} />}
          {error ? (
            <p className="error" role="alert">
              {error}
            </p>
          ) : (
            chosen &&
            (!details || (details.files.length > 0 && !versions)) && (
              <p role="status">
                <LoaderCircle className="spin" /> {t("Loading…")}
              </p>
            )
          )}
        </div>
      </div>
    </Modal>
  );
}

function Comparison({
  versions: { file, before, after },
  take,
}: {
  versions: Versions;
  take: (version: Doc) => void;
}) {
  // A deleted file is offered as it was before.
  const version = (after ?? before)!;
  const texts = after
    ? comparedTexts(before, after)
    : { before: undefined, after: comparedTexts(null, before!).after };
  return (
    <>
      <div className="commits-version">
        <b>{basename(file.path)}</b>
        <button className="border" onClick={() => take(version)}>
          {t("Use this version")}
        </button>
      </div>
      {before?.bytes || after?.bytes ? (
        <p>
          {t("{name} is not text, so Clover can’t show what changed in it.", {
            name: basename(file.path),
          })}
        </p>
      ) : (
        <div className={after ? "commits-text" : "commits-text deleted-file"}>
          <ReadOnlyChanges name={file.path} {...texts} />
        </div>
      )}
    </>
  );
}
