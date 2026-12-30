import { Modal } from "../ui/common";
import { rich } from "../i18n/rich";
import { plural, t } from "../i18n/translate";

// The user and a newer commit changed the same place. Nothing has changed yet.
export function ClashDialog({
  files,
  choose,
}: {
  files: string[];
  choose: (choice: "both" | "theirs" | "ignore") => void;
}) {
  const ignore = () => choose("ignore");
  return (
    <Modal title={t("GitHub has a newer version")} close={ignore}>
      <p>
        {plural(
          files.length,
          "You and a newer commit changed the same place in {count} file:",
          "You and newer commits changed the same places in {count} files:",
        )}
      </p>
      <ul className="delete-files">
        {files.map((path) => (
          <li key={path}>{path}</li>
        ))}
      </ul>
      <p>
        {rich(
          "<b>See the conflict</b> shows both versions, and you choose what to keep. <b>Use GitHub’s version</b> replaces yours, which stays in History. <b>Ignore for now</b> changes nothing until you choose Get changes again.",
        )}
      </p>
      <div className="actions">
        <button onClick={ignore}>{t("Ignore for now")}</button>
        <button className="border" onClick={() => choose("theirs")}>
          {t("Use GitHub’s version")}
        </button>
        <button data-focus className="primary" onClick={() => choose("both")}>
          {t("See the conflict")}
        </button>
      </div>
    </Modal>
  );
}
