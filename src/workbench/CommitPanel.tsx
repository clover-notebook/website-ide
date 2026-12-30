import { useRef, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FolderGit2,
  GitCommitHorizontal,
  GitPullRequest,
  PackageMinus,
  PackagePlus,
  RefreshCw,
  Trash2,
  Undo2,
} from "lucide-react";
import type { Change } from "../repositories/commit";
import type { PullReport } from "../repositories/pull";
import { shortDate } from "../editor/authors";
import type { SetAside } from "../model";
import { basename, dirname } from "../paths";
import { pullRequestPage } from "../repositories/log";
import { FileIcon, IconButton } from "../ui/common";
import { Fold } from "../ui/Fold";
import { Rearrange } from "../ui/Rearrange";
import { BranchButton, BranchList } from "./BranchList";
import { ChangeKind } from "./ChangeKind";
import { Opening } from "./Opening";
import "./repository.css";
import type { Dialog } from "./types";
import type { RepositoryState } from "./useRepository";
import { plural, t } from "../i18n/translate";

export function CommitPanel({
  repository: r,
  open,
  showChange,
  loading,
  chooseRepository,
  showDialog,
}: {
  repository: RepositoryState;
  open: (path: string, cell?: string, line?: number) => void;
  showChange: (change: Change) => void;
  // The path of the file whose committed version is on its way.
  loading?: string;
  chooseRepository?: () => void;
  showDialog: (dialog: Dialog) => void;
}) {
  const [showBranches, setShowBranches] = useState(false);
  const [showSkipped, setShowSkipped] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const description = useRef<HTMLTextAreaElement>(null);
  const { opened, changes } = r;
  if (!opened)
    return (
      <div className="side-body">
        <p>
          {t(
            "This workspace is not from a GitHub repository. Open one to edit it here and commit your changes.",
          )}
        </p>
        <button className="border" onClick={chooseRepository}>
          {t("Open repository")}
        </button>
      </div>
    );
  const pullRequest = pullRequestPage(opened);
  const files = plural(changes.length, "{count} file", "{count} files");
  return (
    <div className="side-body commit-panel">
      <header className="commit-repository">
        <a
          href={`https://github.com/${opened.path}/tree/${opened.branch}`}
          target="_blank"
          rel="noreferrer"
          title={t("Open {path} on GitHub", { path: opened.path })}
        >
          <FolderGit2 />
          <span>
            <b>
              {basename(opened.path)}
              <ExternalLink />
            </b>
            <small>
              {dirname(opened.path)} ·{" "}
              {opened.isPrivate ? t("Private") : t("Public")}
            </small>
          </span>
        </a>
        <div>
          <BranchButton
            repository={r}
            open={showBranches}
            toggle={() => setShowBranches(!showBranches)}
          />
          <button
            className={r.newer ? "primary" : undefined}
            disabled={!!r.busy || r.conflicts.length > 0}
            title={t("Get what others changed on GitHub")}
            onClick={() => void r.getChanges()}
          >
            <RefreshCw className={r.busy === "getting" ? "spin" : undefined} />
            {r.busy === "getting" ? t("Getting changes…") : t("Get changes")}
          </button>
        </div>
        {r.newer && (
          <p role="status">
            {t(
              "GitHub has a newer version. Your own changes stay when you get it.",
            )}
          </p>
        )}
        <div className="commit-more">
          <button onClick={() => showDialog({ type: "commits" })}>
            <GitCommitHorizontal />
            {t("Earlier commits")}
          </button>
          {pullRequest && (
            <a
              href={pullRequest}
              target="_blank"
              rel="noreferrer"
              title={t("Ask on GitHub to bring {branch} into the main branch", {
                branch: opened.branch,
              })}
            >
              <GitPullRequest />
              {t("Open pull request")}
              <ExternalLink />
            </a>
          )}
        </div>
        <Fold open={showBranches} className="branch-list">
          <BranchList
            repository={r}
            close={() => setShowBranches(false)}
            showDialog={showDialog}
          />
        </Fold>
      </header>
      <Opening repository={r} />
      {r.conflicts.length > 0 && (
        <div role="list" aria-label={t("Files with conflicts")}>
          <p>
            {t(
              "Changed by you and on GitHub in the same place. Open each file and choose what to keep.",
            )}
          </p>
          <div className="commit-files">
            {r.conflicts.map(({ doc, cell, line }) => (
              <div role="listitem" key={doc.id}>
                <button
                  title={doc.name}
                  onClick={() => open(doc.name, cell, line)}
                >
                  <FileIcon name={doc.name} />
                  <span>{basename(doc.name)}</span>
                  <small>{dirname(doc.name)}</small>
                  <b aria-label={t("conflict")} title={t("conflict")}>
                    !
                  </b>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
      {r.report && <Report report={r.report} />}
      <form
        ref={form}
        onSubmit={(e) => {
          e.preventDefault();
          void r.commit();
        }}
      >
        <div
          className="commit-text"
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            if (e.ctrlKey || e.metaKey) {
              // Elsewhere this shortcut runs the program.
              e.stopPropagation();
              form.current?.requestSubmit();
            } else if (e.target === description.current) return;
            // Enter in the title must not commit by accident.
            else description.current?.focus();
            e.preventDefault();
          }}
        >
          <input
            aria-label={t("Commit title")}
            placeholder={t("Title")}
            autoComplete="off"
            value={r.text.title}
            onChange={(e) => r.setText({ ...r.text, title: e.target.value })}
          />
          <textarea
            ref={description}
            aria-label={t("Commit description")}
            placeholder={t("Description (optional)")}
            rows={3}
            value={r.text.description}
            onChange={(e) =>
              r.setText({ ...r.text, description: e.target.value })
            }
          />
        </div>
        {r.connected ? (
          <button
            className="primary"
            disabled={
              !!r.busy ||
              r.conflicts.length > 0 ||
              !changes.length ||
              !r.text.title.trim()
            }
          >
            {r.busy === "committing"
              ? t("Committing…")
              : changes.length
                ? t("Commit {files} to {branch}", {
                    files,
                    branch: opened.branch,
                  })
                : t("Commit")}
          </button>
        ) : (
          <>
            <p>
              {t(
                "You can edit and run this repository. To commit, connect a GitHub account that may change it.",
              )}
            </p>
            <button
              type="button"
              className="primary"
              onClick={chooseRepository}
            >
              {t("Connect GitHub")}
            </button>
          </>
        )}
      </form>
      {r.error && (
        <p className="error" role="alert">
          {r.error}
        </p>
      )}
      {!opened.isPrivate && changes.length > 0 && (
        <p>
          {t("This repository is public. Anyone can read what you commit.")}
        </p>
      )}
      {changes.length > 0 && (
        <div className="commit-heading">
          <h3>{t("Changes")}</h3>
          <button
            disabled={!!r.busy || r.conflicts.length > 0}
            title={t(
              "Take these changes out of your files and keep them for later",
            )}
            onClick={() => void r.uncommitted.setAside()}
          >
            <PackageMinus />
            {r.busy === "aside" ? t("Setting aside…") : t("Set aside")}
          </button>
        </div>
      )}
      {changes.length ? (
        <div role="list" aria-label={t("Changed files")}>
          <Rearrange
            className="commit-files"
            order={changes.map(({ path }) => path).join("\n")}
          >
            {changes.map((change) => {
              const { path, kind, from } = change;
              return (
                <div role="listitem" key={path} data-item={path}>
                  <button
                    aria-busy={loading === path}
                    title={t("Show what changed in {name}", {
                      name: from ? `${from} → ${path}` : path,
                    })}
                    onClick={() => showChange(change)}
                  >
                    <FileIcon name={path} />
                    <span>{basename(path)}</span>
                    <small>{dirname(path)}</small>
                    <ChangeKind kind={kind} loading={loading === path} />
                  </button>
                  <IconButton
                    label={t("Undo these changes")}
                    disabled={!!r.busy}
                    onClick={() => void r.uncommitted.undo(change)}
                  >
                    <Undo2 />
                  </IconButton>
                </div>
              );
            })}
          </Rearrange>
        </div>
      ) : (
        <p>{t("No changes since the last commit.")}</p>
      )}
      {r.current.setAside && (
        <Aside
          list={r.current.setAside}
          blocked={!!r.busy || r.conflicts.length > 0}
          bringBack={(aside) => void r.uncommitted.bringBack(aside)}
          remove={(aside) => showDialog({ type: "forget-aside", aside })}
        />
      )}
      {opened.skipped.length > 0 && (
        <>
          <button
            className="commit-skipped"
            aria-expanded={showSkipped}
            onClick={() => setShowSkipped(!showSkipped)}
          >
            {showSkipped ? <ChevronDown /> : <ChevronRight />}
            {plural(
              opened.skipped.length,
              "{count} file is only on GitHub",
              "{count} files are only on GitHub",
            )}
          </button>
          <Fold open={showSkipped}>
            <p>
              {t(
                "Clover can’t open these because of their size, name or type. Commits leave them as they are.",
              )}
            </p>
            <ul>
              {opened.skipped.map((path) => (
                <li key={path}>{path}</li>
              ))}
            </ul>
          </Fold>
        </>
      )}
    </div>
  );
}

// What the user should know after getting changes, besides conflicts.
function Report({ report }: { report: PullReport }) {
  const lines = [
    ...report.copies.map(({ path, copy }) =>
      t(
        "{path} changed on both sides. GitHub’s version is in {copy}. Copy what you need, then delete the one you don’t want.",
        { path, copy },
      ),
    ),
    ...report.deletedThere.map((path) =>
      t(
        "{path} was deleted on GitHub, but you changed it, so it is still here.",
        { path },
      ),
    ),
    ...report.deletedHere.map((path) =>
      t("You deleted {path}, but it changed on GitHub, so it is back.", {
        path,
      }),
    ),
  ];
  if (!lines.length) return;
  return (
    <ul aria-label={t("Changes from GitHub")}>
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}

// Changes that wait outside the files.
function Aside({
  list,
  blocked,
  bringBack,
  remove,
}: {
  list: SetAside[];
  blocked: boolean;
  bringBack: (aside: SetAside) => void;
  remove: (aside: SetAside) => void;
}) {
  return (
    <>
      <div className="commit-heading">
        <h3>{t("Set aside||what is set aside")}</h3>
      </div>
      <div role="list" aria-label={t("Changes set aside")}>
        {list.map((aside) => {
          const { id, when, branch, files } = aside;
          const names = files.map(({ path }) => path);
          return (
            <div role="listitem" key={id} className="commit-aside">
              <span title={names.join("\n")}>
                <b>{names.map(basename).join(", ")}</b>
                <small>
                  <bdi>{shortDate(when)}</bdi> · <bdi>{branch}</bdi>
                </small>
              </span>
              <IconButton
                label={t("Bring back")}
                disabled={blocked}
                onClick={() => bringBack(aside)}
              >
                <PackagePlus />
              </IconButton>
              <IconButton label={t("Delete")} onClick={() => remove(aside)}>
                <Trash2 />
              </IconButton>
            </div>
          );
        })}
      </div>
    </>
  );
}
