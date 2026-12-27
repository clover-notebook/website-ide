import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, test } from "@playwright/test";

const source = `#include <stdio.h>
int main(void) {
  char word[20];
  FILE *in = fopen("data/in.txt", "r");
  fscanf(in, "%19s", word);
  FILE *out = fopen("data/out.txt", "w");
  fprintf(out, "%s!", word);
  fclose(out);
  FILE *log = fopen("log.txt", "w");
  fputs("done", log);
  fclose(log);
  puts("wrote both");
}
`;
const files = {
  "main.c": source,
  "data/in.txt": "hello",
  "build/CMakeCache.txt": "",
  "build/main.o": "x",
};

test.beforeEach(({ page }) => {
  page.on("pageerror", (error) => {
    throw error;
  });
});

test("opens a folder and keeps what its program writes", async ({
  page,
}, info) => {
  const root = info.outputPath("greeting");
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  await page.goto("./");
  const choosing = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Open folder" }).click();
  await (await choosing).setFiles(root);
  await expect(page.locator(".file-row")).toHaveText(["main.c"]);
  await expect(page.getByText("Opened a copy of greeting.")).toBeVisible();
  await expect(page.locator(".tree-root")).toContainText("greeting");

  await page.keyboard.press("F8");
  await expect(page.locator(".console")).toContainText("wrote both", {
    timeout: 60_000,
  });
  await page
    .getByRole("button", { name: /^Files/ })
    .last()
    .click();
  await page
    .getByRole("button", { name: "Keep data/out.txt in project" })
    .click();
  await expect(page.locator(".written-file .kept")).toHaveCount(1);
  await page.getByRole("button", { name: "Keep log.txt in project" }).click();
  await expect(page.locator(".file-row")).toHaveText(["log.txt", "main.c"]);
  await page.getByRole("button", { name: "data", exact: true }).click();
  await page.locator(".file-row", { hasText: "out.txt" }).click();
  await expect(page.locator(".cm-content")).toHaveText("hello!");
  await expect(page.getByText("Saved locally")).toBeVisible();
  await page.reload();
  await expect(page.locator(".cm-content")).toHaveText("hello!");
});

test("a dropped folder can join the open project", async ({ page }) => {
  await page.goto("./");
  await expect(page.getByRole("button", { name: "Open folder" })).toBeVisible();
  await page.evaluate(
    (files) => {
      // A browser only makes such entries for a real drop.
      type Tree = { [name: string]: Tree | string };
      const entry = (name: string, tree: Tree | string): unknown =>
        typeof tree === "string"
          ? {
              name,
              isDirectory: false,
              file: (done: (file: File) => void) =>
                done(new File([tree], name)),
            }
          : {
              name,
              isDirectory: true,
              createReader() {
                const all = Object.entries(tree).map(([n, t]) => entry(n, t));
                return {
                  readEntries: (done: (some: unknown[]) => void) =>
                    done(all.splice(0, 1)),
                };
              },
            };
      const drop = new Event("drop", { bubbles: true, cancelable: true });
      Object.assign(drop, {
        dataTransfer: {
          files: [],
          types: ["Files"],
          items: [{ webkitGetAsEntry: () => entry("lib", files) }],
        },
      });
      document.querySelector(".workbench")!.dispatchEvent(drop);
    },
    { "list.c": "int size;", inc: { "list.h": "extern int size;" } },
  );
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("inc/list.h");
  await dialog.getByLabel("Destination").selectOption("both");
  await expect(dialog).toContainText("lib/inc/list.h");
  await dialog.getByRole("button", { name: "Import files" }).click();
  await expect(
    page.getByRole("button", { name: "lib", exact: true }),
  ).toBeVisible();
});
