import { useDeferredValue, useEffect, useMemo, useState } from "react";
import {
  Box,
  Braces,
  Command as CommandIcon,
  Hash,
  Variable,
  type LucideIcon,
} from "lucide-react";
import { matchName, type NameKind } from "../editor/names";
import type { Doc } from "../model";
import { keyHint, Modal } from "../ui/common";
import type { Location } from "../ui/Sidebar";
import type { Action } from "./types";
import { useNames, type NameInFile } from "./useNames";
import { t } from "../i18n/translate";
import "./palette.css";

const nameIcons: Record<NameKind, LucideIcon> = {
  function: Braces,
  type: Box,
  macro: Hash,
  variable: Variable,
};
// More than anyone reads. Another letter finds the rest.
const mostNames = 60;
const mostItems = 200;

function bestNames(names: NameInFile[], query: string) {
  const groups: NameInFile[][] = [[], [], [], []];
  for (const name of names) {
    const rank = matchName(name.name, query);
    if (rank !== undefined) groups[rank].push(name);
  }
  return groups.flat().slice(0, mostNames);
}

type Item = Action & { place?: string };

export function Palette({
  files,
  actions,
  sources,
  open,
  close,
}: {
  // Opening each file, and everything the menus offer.
  files: Action[];
  actions: Action[];
  // Where functions, types, macros and variables are looked up.
  sources: Doc[];
  open: (location: Location) => void;
  close: () => void;
}) {
  const [query, search] = useState(""),
    [index, select] = useState(0);
  const { names, complete } = useNames(sources);
  // Going through many thousand names must not hold up typing.
  const wanted = useDeferredValue(query);
  const found = useMemo(
    (): Item[] =>
      bestNames(names, wanted.trim()).map(({ name, kind, line, doc, cell }) => {
        const Icon = nameIcons[kind];
        return {
          label: kind === "function" ? name + "()" : name,
          icon: <Icon />,
          place: cell ? doc.name : `${doc.name}:${line}`,
          do: () => open({ doc, cell, line }),
        };
      }),
    [names, wanted, open],
  );
  const fits = (a: Action) =>
    !a.disabled && a.label.toLowerCase().includes(query.toLowerCase());
  const matches: Item[] = [
    ...files.filter(fits),
    ...found,
    ...actions.filter(fits),
  ].slice(0, mostItems);
  function choose(action: Action) {
    close();
    action.do();
  }
  useEffect(() => {
    document
      .querySelector(".commands .picked")
      ?.scrollIntoView({ block: "nearest" });
  }, [index]);
  return (
    <Modal title={t("Search files, functions and commands")} close={close}>
      <input
        data-focus
        placeholder={t("Type a filename, function or command…")}
        value={query}
        onChange={(e) => {
          search(e.target.value);
          select(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && matches[index]) {
            e.preventDefault();
            choose(matches[index]);
          }
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            select(
              Math.max(
                0,
                Math.min(
                  matches.length - 1,
                  index + (e.key === "ArrowDown" ? 1 : -1),
                ),
              ),
            );
          }
        }}
      />
      <div className="commands">
        {matches.map((a, i) => (
          <button
            key={i + a.label}
            className={i === index ? "picked" : ""}
            onClick={() => choose(a)}
          >
            {a.icon ?? <CommandIcon />}
            {a.place ? <bdi className="found-name">{a.label}</bdi> : a.label}
            <span className="fill" />
            {a.place && <small className="found-place">{a.place}</small>}
            {a.checked !== undefined && (
              <small aria-hidden="true">{a.checked ? t("On") : t("Off")}</small>
            )}
            {a.key && keyHint(a.key)}
          </button>
        ))}
        {!complete && query && <p>{t("Reading…")}</p>}
        {complete && !matches.length && <p>{t("No results")}</p>}
      </div>
    </Modal>
  );
}
