import { expect, test, type Page } from "@playwright/test";
import { FakeGitHub } from "./fakeGitHub";
import { keysOnly } from "./keysOnly";

const editor = (page: Page) => page.locator(".cm-content").first();
const explorerFile = (page: Page, name: string) =>
  page.locator(".file-row").filter({ hasText: name });
const rail = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "Workspace navigation" })
    .getByRole("button", { name, exact: true });
const changed = (page: Page) =>
  page.getByRole("list", { name: "Changed files" });
const aside = (page: Page) =>
  page.getByRole("list", { name: "Changes set aside" });
const authors = (page: Page) => page.locator(".cm-author-first");

const lines = (...text: string[]) => text.join("\n") + "\n";
const first = lines("int a = 1;", "int b = 2;", "int c = 3;");
const second = lines("int a = 1;", "int b = 20;", "int c = 3;");

// Opens a repository with two commits.
async function open(page: Page) {
  const github = new FakeGitHub();
  github.path = "ada/engine";
  await github.edit({ "main.c": first, "util.c": "int u;\n" }, "main", {
    message: "Start the engine",
  });
  await github.edit({ "main.c": second }, "main", {
    message: "Make b larger\n\nIt was too small.",
    author: "Grace Hopper",
  });
  await keysOnly(page);
  page.on("pageerror", (error) => {
    throw error;
  });
  await page.route("https://api.github.com/**", async (route) => {
    const request = route.request();
    const cors = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "Authorization, Content-Type",
      "access-control-allow-methods": "GET, POST, PATCH, PUT",
    };
    if (request.method() === "OPTIONS")
      return route.fulfill({ status: 204, headers: cors });
    const answer = await github.fetch(request.url(), {
      method: request.method(),
      headers: await request.allHeaders(),
      body: request.postData() ?? undefined,
    });
    await route.fulfill({
      status: answer.status,
      headers: cors,
      body: Buffer.from(await answer.arrayBuffer()),
    });
  });
  await page.goto("./");
  await rail(page, "GitHub").click();
  const panel = page.locator(".github-panel");
  await panel.getByRole("button", { name: "Add a key" }).click();
  const dialog = page.getByRole("dialog", { name: "Add a GitHub key" });
  await dialog.getByLabel("Key", { exact: true }).fill(github.token);
  await dialog.getByRole("button", { name: "Add key", exact: true }).click();
  await panel.getByRole("button", { name: /^engine/ }).click();
  await explorerFile(page, "main.c").click();
  await expect(editor(page)).toContainText("int b = 20;");
  return github;
}
async function write(page: Page, text: string) {
  await editor(page).click();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText(text);
}

test("undo the changes of a file, and set changes aside for later", async ({
  page,
}) => {
  const github = await open(page);
  await write(page, "int mine;\n");
  await page.getByTitle("Changes to commit").click();
  await changed(page).getByText("main.c").hover();
  await changed(page).getByRole("button", { name: "Undo these" }).click();
  await expect(editor(page)).toContainText("int b = 20;");
  await expect(
    page.getByText("No changes since the last commit."),
  ).toBeVisible();

  await write(page, second.replace("c = 3", "c = 30"));
  await page.getByRole("button", { name: "Set aside" }).click();
  await expect(editor(page)).toContainText("int c = 3;");
  await expect(aside(page)).toContainText("main.c");

  // They survive a reload, and come back on top of a newer commit.
  await expect(page.locator(".saved")).toContainText("Saved locally");
  await page.reload();
  await github.edit({ "main.c": second.replace("a = 1", "a = 10") });
  await page.getByTitle("Changes to commit").click();
  await page.getByRole("button", { name: "Get changes" }).click();
  await expect(editor(page)).toContainText("int a = 10;");
  await aside(page).getByRole("button", { name: "Bring back" }).click();
  await expect(editor(page)).toContainText("int c = 30;");
  await expect(editor(page)).toContainText("int a = 10;");
  await expect(aside(page)).toHaveCount(0);

  // Where the same line changed since, the user chooses.
  await page.getByRole("button", { name: "Set aside" }).click();
  await write(page, "int a = 10;\nint b = 20;\nint c = 4;\n");
  await aside(page).getByRole("button", { name: "Bring back" }).click();
  await page.getByRole("button", { name: "Keep the one set aside" }).click();
  await expect(editor(page)).toContainText("int c = 30;");
  await expect(editor(page)).not.toContainText("int c = 4;");
  await aside(page).getByRole("button", { name: "Delete" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete" })
    .click();
  await expect(aside(page)).toHaveCount(0);
});

test("look at earlier commits and take a file from one", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Commit", exact: true }).click();
  await page.getByRole("button", { name: "Earlier commits" }).click();
  const dialog = page.getByRole("dialog", { name: "Earlier commits" });
  const commits = dialog.getByRole("list", { name: "Commits" });
  await expect(commits.getByRole("listitem")).toHaveCount(2);
  await expect(dialog).toContainText("It was too small.");
  await expect(dialog.locator(".cm-line-edited")).toHaveText("int b = 20;");
  await commits.getByRole("button", { name: "Start the engine" }).click();
  await expect(
    dialog.getByRole("list", { name: "Changed files" }).getByRole("listitem"),
  ).toHaveCount(2);
  await dialog.getByRole("button", { name: "util.c" }).click();
  await expect(dialog.locator(".cm-content")).toContainText("int u;");
  await page.keyboard.press("Escape");

  // Of one file.
  await rail(page, "Explorer").click();
  await explorerFile(page, "main.c").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Earlier commits" }).click();
  await page.getByRole("button", { name: "Start the engine" }).click();
  await expect(page.getByRole("dialog").locator(".cm-content")).toContainText(
    "int b = 2;",
  );
  await page.getByRole("button", { name: "Use this version" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(editor(page)).toContainText("int b = 2;");
  await expect(editor(page)).not.toContainText("int b = 20;");
});

test("see who last changed each line", async ({ page }) => {
  await open(page);
  await editor(page).getByText("b").first().click({ button: "right" });
  await page.getByRole("menuitem", { name: "Who changed each line" }).click();
  await expect(authors(page)).toHaveText([
    /^Ada Lovelace/,
    /^Grace Hopper/,
    /^Ada Lovelace/,
  ]);
  await editor(page).click();
  await page.keyboard.press("Control+Home");
  await page.keyboard.insertText("int fresh;\n");
  await expect(authors(page)).toHaveText([
    /^Not committed/,
    /^Ada Lovelace/,
    /^Grace Hopper/,
    /^Ada Lovelace/,
  ]);
  await authors(page).filter({ hasText: "Grace" }).click();
  const dialog = page.getByRole("dialog", {
    name: "Earlier commits of main.c",
  });
  await expect(dialog.locator(".commits-title")).toContainText("Make b larger");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "View", exact: true }).click();
  await page
    .getByRole("menuitemcheckbox", { name: "Who changed each line" })
    .click();
  await expect(authors(page)).toHaveCount(0);
});

test("a branch other than the main one links to its pull request", async ({
  page,
}) => {
  const github = await open(page);
  await page.getByRole("button", { name: "Commit", exact: true }).click();
  const link = page.getByRole("link", { name: "Open pull request" });
  await expect(page.getByRole("button", { name: "Get changes" })).toBeVisible();
  await expect(link).toHaveCount(0);
  await github.edit({ "main.c": first }, "fix");
  await page.locator(".branch-button").click();
  await page
    .locator(".branch-list")
    .getByRole("button", { name: "fix" })
    .click();
  await expect(link).toHaveAttribute(
    "href",
    "https://github.com/ada/engine/compare/fix?expand=1",
  );
});
