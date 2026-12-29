import { useDeferredValue, useEffect, useMemo, useState } from "react";
import {
  CaseSensitive,
  ChevronDown,
  ChevronRight,
  Regex,
  Replace,
  ReplaceAll,
  WholeWord,
  type LucideIcon,
} from "lucide-react";
import {
  expressionOf,
  findInFiles,
  replacer,
  type Match,
  type Query,
} from "../findInFiles";
import type { Doc } from "../model";
import { FileIcon, IconButton } from "./common";
import type { Location } from "./Sidebar";
import { VisibleRows } from "./VisibleRows";
import { formatNumber, plural, t } from "../i18n/translate";
import "./search.css";

export type ReplaceText = (
  query: Query,
  replacement: string,
  only?: { file?: string; match?: Match },
) => void;

export type Replaced = { message: string; undo: () => void };

// More than anyone reads, and few enough to find at every key press.
const most = 2000;

type Row = { file: Doc; count: number; folded: boolean } | Match;
const rowKey = (row: Row) => ("file" in row ? row.file.id : row.key);

// What was typed last, for the next time the panel opens.
let last = {
  query: {
    text: "",
    matchCase: false,
    wholeWord: false,
    pattern: false,
  } satisfies Query as Query,
  replacement: "",
  replacing: false,
};

function Switch({
  label,
  Icon,
  on,
  change,
}: {
  label: string;
  Icon: LucideIcon;
  on: boolean;
  change: (on: boolean) => void;
}) {
  return (
    <button
      className="icon"
      aria-label={label}
      title={label}
      aria-pressed={on}
      onClick={() => change(!on)}
    >
      <Icon />
    </button>
  );
}

/** Finds text in all files, and replaces it. */
export function Search({
  files,
  open,
  replace,
  replaced,
}: {
  files: Doc[];
  open: (where: Location) => void;
  replace: ReplaceText;
  replaced?: Replaced;
}) {
  const [state, setState] = useState(() => ({
    ...last,
    query: { ...last.query, text: "" },
  }));
  const { query, replacement, replacing } = state;
  useEffect(() => {
    last = state;
  }, [state]);
  const change = (patch: Partial<typeof last>) =>
    setState((old) => ({ ...old, ...patch }));
  const ask = (patch: Partial<Query>) =>
    setState((old) => ({ ...old, query: { ...old.query, ...patch } }));
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());

  // Looking through a large project must not hold up typing.
  const wanted = useDeferredValue(query);
  const sources = useDeferredValue(files);
  const { found, more, problem } = useMemo(() => {
    const none = { found: [] as Match[], more: false, problem: "" };
    try {
      const expression = expressionOf(wanted);
      return expression
        ? { ...none, ...findInFiles(sources, expression, most) }
        : none;
    } catch (error) {
      // "Invalid regular expression: /(/gm: Unterminated group"
      const reason = String((error as Error).message);
      return { ...none, problem: reason.replace(/^.*\/\w*: /s, "") };
    }
  }, [wanted, sources]);
  const rows = useMemo(() => {
    const byFile = new Map<Doc, Match[]>();
    for (const match of found) {
      const list = byFile.get(match.doc);
      if (list) list.push(match);
      else byFile.set(match.doc, [match]);
    }
    return [...byFile].flatMap(([file, list]): Row[] => [
      { file, count: list.length, folded: folded.has(file.id) },
      ...(folded.has(file.id) ? [] : list),
    ]);
  }, [found, folded]);
  const newText = useMemo(
    () => replacer(wanted, replacement),
    [wanted, replacement],
  );
  // What is on show belongs to an earlier text for a moment.
  const current = wanted === query && sources === files;

  function fold(id: string) {
    const next = new Set(folded);
    if (!next.delete(id)) next.add(id);
    setFolded(next);
  }

  return (
    <div className="side-body search">
      <div className="search-row">
        <IconButton
          label={replacing ? t("Hide replace") : t("Show replace")}
          aria-expanded={replacing}
          onClick={() => change({ replacing: !replacing })}
        >
          {replacing ? <ChevronDown /> : <ChevronRight />}
        </IconButton>
        <div className="search-fields">
          <div className="search-field">
            <input
              autoFocus
              id="workspace-search"
              aria-label={t("Search all files")}
              placeholder={t("Search all files")}
              aria-invalid={!!problem}
              value={query.text}
              spellCheck={false}
              autoCapitalize="none"
              onChange={(e) => ask({ text: e.target.value })}
            />
            <Switch
              label={t("Match case")}
              Icon={CaseSensitive}
              on={query.matchCase}
              change={(matchCase) => ask({ matchCase })}
            />
            <Switch
              label={t("Whole word")}
              Icon={WholeWord}
              on={query.wholeWord}
              change={(wholeWord) => ask({ wholeWord })}
            />
            <Switch
              label={t("Pattern (regular expression)")}
              Icon={Regex}
              on={query.pattern}
              change={(pattern) => ask({ pattern })}
            />
          </div>
          {replacing && (
            <div className="search-field">
              <input
                aria-label={t("Replace with")}
                placeholder={t("Replace with")}
                value={replacement}
                spellCheck={false}
                autoCapitalize="none"
                onChange={(e) => change({ replacement: e.target.value })}
              />
              <IconButton
                label={t("Replace all in all files")}
                disabled={!found.length || !current}
                onClick={() => replace(query, replacement)}
              >
                <ReplaceAll />
              </IconButton>
            </div>
          )}
        </div>
      </div>
      {replaced && (
        <p className="search-replaced" role="status">
          {replaced.message}
          <button onClick={replaced.undo}>{t("Undo")}</button>
        </p>
      )}
      {problem ? (
        <p className="error" role="alert">
          {t("This pattern can’t be read: {problem}", { problem })}
        </p>
      ) : (
        query.text && (
          <p role="status">
            {more
              ? t("More than {count} matches", { count: most })
              : plural(found.length, "{count} match", "{count} matches")}
          </p>
        )
      )}
      <div className="search-results">
        <VisibleRows
          rows={rows}
          rowKey={rowKey}
          rowText={(row) =>
            "file" in row
              ? { text: row.file.name, indent: 60 }
              : { text: row.before + row.text + row.after, indent: 40 }
          }
        >
          {(row) =>
            "file" in row ? (
              <div className="search-file" data-item={row.file.id}>
                <button
                  aria-expanded={!row.folded}
                  onClick={() => fold(row.file.id)}
                >
                  {row.folded ? <ChevronRight /> : <ChevronDown />}
                  <FileIcon name={row.file.name} />
                  <bdi>{row.file.name}</bdi>
                  <small>{formatNumber(row.count)}</small>
                </button>
                {replacing && (
                  <IconButton
                    label={t("Replace all in {name}", { name: row.file.name })}
                    disabled={!current}
                    onClick={() =>
                      replace(query, replacement, { file: row.file.id })
                    }
                  >
                    <ReplaceAll />
                  </IconButton>
                )}
              </div>
            ) : (
              <div className="search-match" data-item={row.key}>
                <button
                  title={`${row.doc.name}:${row.line}`}
                  onClick={() =>
                    open({
                      doc: row.doc,
                      cell: row.cell,
                      line: row.line,
                      col: row.col,
                      len: row.text.split("\n", 1)[0].length,
                    })
                  }
                >
                  <small>{row.line}</small>
                  <code>
                    {row.before}
                    {replacing ? (
                      <>
                        <del>{row.text}</del>
                        <ins>{newText(row.found)}</ins>
                      </>
                    ) : (
                      <mark>{row.text}</mark>
                    )}
                    {row.after}
                  </code>
                </button>
                {replacing && (
                  <IconButton
                    label={t("Replace this one")}
                    disabled={!current}
                    onClick={() => replace(query, replacement, { match: row })}
                  >
                    <Replace />
                  </IconButton>
                )}
              </div>
            )
          }
        </VisibleRows>
      </div>
    </div>
  );
}
