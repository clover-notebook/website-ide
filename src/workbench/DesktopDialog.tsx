import { appLink, repositoryHash } from "../links/link";
import type { Workspace } from "../model";
import { Modal } from "../ui/common";
import { rich } from "../i18n/rich";
import { t } from "../i18n/translate";
import { desktopApp } from "./links";

// Takes a workspace over to the desktop app. A page can't find out whether the app
// is installed, so the window always says where to get it.
export function DesktopDialog({
  workspace: { name, repository },
  exportWorkspace,
  close,
}: {
  workspace: Workspace;
  exportWorkspace: () => void;
  close: () => void;
}) {
  return (
    <Modal
      title={t("Open {name} in the desktop app", {
        name: repository?.path ?? name,
      })}
      close={close}
    >
      {repository ? (
        <p>
          {t(
            "The app gets the branch {branch} from GitHub. Commit your changes first to have them there too.",
            { branch: repository.branch },
          )}
        </p>
      ) : (
        <p>
          {rich(
            "Download this workspace as a ZIP file, then choose <b>Open a ZIP file…</b> in the <b>File</b> menu of the app.",
            { b: (text) => <b>{text}</b> },
          )}
        </p>
      )}
      <p>
        {rich("The app isn’t installed yet? <a>Get the desktop app</a>", {
          a: (text) => (
            <a href={desktopApp} target="_blank" rel="noreferrer">
              {text}
            </a>
          ),
        })}
      </p>
      <div className="actions">
        <button className="border" onClick={close}>
          {t("Close")}
        </button>
        {repository ? (
          <button
            data-focus
            className="primary"
            onClick={() => location.assign(appLink(repositoryHash(repository)))}
          >
            {t("Open the app")}
          </button>
        ) : (
          <button data-focus className="primary" onClick={exportWorkspace}>
            {t("Download workspace ZIP")}
          </button>
        )}
      </div>
    </Modal>
  );
}
