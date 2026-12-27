import { expect, test, type Page } from "@playwright/test";
import { strToU8, zipSync } from "fflate";

test.describe.configure({ timeout: 90_000 });
const slow = { timeout: 60_000 };

async function openProject(page: Page, files: Record<string, string>) {
  await page.goto("./");
  await page.locator('input[type="file"]').setInputFiles({
    name: "project.zip",
    mimeType: "application/zip",
    buffer: Buffer.from(
      zipSync(
        Object.fromEntries(
          Object.entries(files).map(([path, text]) => [path, strToU8(text)]),
        ),
      ),
    ),
  });
  await page.getByRole("button", { name: "Open new workspace" }).click();
}
const open = (page: Page, path: string) =>
  page
    .locator(".file-row")
    .filter({ has: page.getByTitle(path, { exact: true }) })
    .click();
const chooser = (page: Page) =>
  page.getByRole("button", { name: "Program to run" });
const terminal = (page: Page) => page.locator(".console");

test.beforeEach(({ page }) => {
  page.on("pageerror", (error) => {
    throw error;
  });
});

const files = {
  "app.c": `#include <stdio.h>
int twice(int x);
int main(int argc, char **argv) {
  int n = 0, sum = 0;
  while (scanf("%d", &n) == 1) sum += twice(n);
  printf("%d arguments, %s, sum %d\\n", argc - 1, argc > 1 ? argv[1] : "-", sum);
}
`,
  "twice.c": "int twice(int x) { return 2 * x; }\n",
  "tests.c": `#include <stdio.h>
int twice(int x);
int main(void) { puts(twice(2) == 4 ? "all good" : "broken"); }
`,
  "numbers.txt": "1 2 3\n4",
};

test("lists programs with arguments and input, and runs the chosen one", async ({
  page,
}) => {
  await openProject(page, files);
  await open(page, "app.c");
  await expect(chooser(page)).toHaveCount(0);
  await page.locator(".menubar").getByRole("button", { name: "Run" }).click();
  await page.getByRole("menuitem", { name: "Project settings…" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Add a program" }).click();
  const app = dialog.getByRole("group", { name: "app" });
  await app.getByLabel("Arguments").fill('"two words" -x');
  await app.getByLabel("Input").selectOption("numbers.txt");
  await dialog.getByRole("button", { name: "Add a program" }).click();
  await expect(
    dialog.getByRole("group", { name: "tests" }).getByLabel("Main file"),
  ).toHaveValue("tests.c");
  await dialog.getByRole("button", { name: "Save" }).click();

  // The first one is chosen, whichever file is open.
  await expect(chooser(page)).toHaveText("app");
  await open(page, "twice.c");
  await page.keyboard.press("F8");
  await expect(terminal(page)).toContainText(
    "2 arguments, two words, sum 20",
    slow,
  );
  await expect(terminal(page)).toContainText("< numbers.txt");

  await chooser(page).click();
  await page.getByRole("menuitemcheckbox", { name: "Run tests" }).click();
  await page.keyboard.press("F8");
  await expect(terminal(page)).toContainText("all good", slow);

  await chooser(page).click();
  await page
    .getByRole("menuitemcheckbox", { name: "Run the open file" })
    .click();
  await expect(chooser(page)).toHaveText("Open file");
  await open(page, "clover-project.json");
  await page.getByRole("button", { name: "Text", exact: true }).click();
  await expect(page.locator(".cm-content")).toContainText(
    '"input": "numbers.txt"',
  );
});

test("offers the programs of CMake", async ({ page }) => {
  await openProject(page, {
    ...files,
    "CMakeLists.txt": `add_executable(app app.c twice.c)
add_executable(checks tests.c twice.c)`,
  });
  await open(page, "twice.c");
  await chooser(page).click();
  await page.getByRole("menuitemcheckbox", { name: "Run checks" }).click();
  await expect(page.getByText("Saved locally")).toBeVisible();
  await page.reload();
  await expect(chooser(page)).toHaveText("checks");
  await page.keyboard.press("F8");
  await expect(terminal(page)).toContainText("all good", slow);
});
