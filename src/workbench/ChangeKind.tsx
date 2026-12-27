import { LoaderCircle } from "lucide-react";
import type { Change } from "../repositories/commit";
import { msg, t } from "../i18n/translate";

const marks: Record<Change["kind"], string> = {
  added: "A",
  changed: "M",
  deleted: "D",
  renamed: "R",
};
const kinds: Record<Change["kind"], string> = {
  added: msg("added"),
  changed: msg("changed"),
  deleted: msg("deleted"),
  renamed: msg("renamed"),
};

// The letter behind a file that says what happened to it.
export const ChangeKind = ({
  kind,
  loading,
}: {
  kind: Change["kind"];
  loading?: boolean;
}) => (
  <b data-kind={kind} aria-label={t(kinds[kind])} title={t(kinds[kind])}>
    {loading ? <LoaderCircle className="spin" /> : marks[kind]}
  </b>
);
