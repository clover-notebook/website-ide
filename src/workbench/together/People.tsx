import { Users } from "lucide-react";
import type { Member } from "../../together/messages";
import { formatNumber, plural, t } from "../../i18n/translate";
import { IconButton } from "../../ui/common";
import "../../editor/otherCarets.css";
import "./together.css";

export const Face = ({ member }: { member: Member }) => (
  <span
    className={`face person-${member.color}` + (member.away ? " away" : "")}
    aria-hidden="true"
  >
    {[...member.name][0]?.toUpperCase()}
  </span>
);

// More would push the search away in a narrow window.
const shown = 2;

/** In the top bar: who is here, or the way to start. */
export function TogetherButton({
  members,
  asking,
  open,
}: {
  // Missing while nobody codes together.
  members?: Member[];
  // How many people wait to be let in.
  asking: number;
  open: () => void;
}) {
  const label = members
    ? plural(
        members.length,
        "Coding together: only you so far",
        "Coding together: {count} people",
      )
    : t("Code together");
  return (
    <IconButton
      label={label}
      textLabel={members ? t("Together") : t("Code together")}
      className={"together" + (members ? " live" : "")}
      onClick={open}
    >
      {members ? (
        <>
          {members.slice(0, shown).map((member) => (
            <Face key={member.id} member={member} />
          ))}
          {members.length > shown && (
            <small>+{formatNumber(members.length - shown)}</small>
          )}
          {asking > 0 && <i className="asking" />}
        </>
      ) : (
        <Users />
      )}
    </IconButton>
  );
}
