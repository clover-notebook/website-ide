import type { SetAside } from "../model";
import { Modal } from "../ui/common";
import { t } from "../i18n/translate";

// Nothing else has these changes, so deleting them can't be undone.
export function ForgetAsideDialog({
  aside,
  confirm,
  close,
}: {
  aside: SetAside;
  confirm: () => void;
  close: () => void;
}) {
  return (
    <Modal title={t("Delete the changes set aside?")} close={close}>
      <p>{t("The changes to these files can’t be brought back afterwards.")}</p>
      <ul className="delete-files">
        {aside.files.map(({ path }) => (
          <li key={path}>{path}</li>
        ))}
      </ul>
      <div className="actions">
        <button data-focus onClick={close}>
          {t("Cancel")}
        </button>
        <button className="danger" onClick={confirm}>
          {t("Delete")}
        </button>
      </div>
    </Modal>
  );
}
