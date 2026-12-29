import type { FolderFile } from "../folderImport";

/** Asks for a folder of the computer. Every main browser can read one. */
export function pickFolder(open: (files: FolderFile[]) => void) {
  const input = document.createElement("input");
  input.type = "file";
  input.webkitdirectory = true;
  input.onchange = () =>
    open(
      [...(input.files ?? [])].map((file) => ({
        file,
        path: file.webkitRelativePath,
      })),
    );
  input.click();
}
