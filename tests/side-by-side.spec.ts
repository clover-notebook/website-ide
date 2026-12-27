import { expect, test, type Page } from "@playwright/test";
import { strToU8, zipSync } from "fflate";

const files = {
  "list.c": '#include "list.h"\nint list_size(void) { return 3; }\n',
  "list.h": "#pragma once\nint list_size(void);\n",
  "main.c":
    '#include <stdio.h>\n#include "list.h"\nint main(void) { printf("%d items", list_size()); }\n',
  "notes.md": "# Notes\n\nSome text\n",
};

async function openFiles(page: Page) {
  page.on("pageerror", (error) => {
    throw error;
  });
  await page.goto("./");
  await page.locator('input[type="file"]').setInputFiles({
    name: "list.zip",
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
  await openFile(page, "list.c");
}
const openFile = (page: Page, name: string) =>
  page.locator(".file-row").getByText(name, { exact: true }).click();
const side = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true });
const sides = (page: Page) => page.locator(".side-file > header > span[title]");

test("shows a source and its header, and everything follows the one in use", async ({
  page,
}) => {
  await openFiles(page);
  await page.locator(".cm-content").click();
  await page.keyboard.press("Shift+F4");
  await expect(sides(page)).toHaveText(["list.c", "list.h"]);
  await expect(page.locator(".tab.current")).toContainText("list.c");

  // One click both changes file and places the cursor.
  await side(page, "list.h").locator(".cm-line").nth(1).click();
  await expect(page.locator(".tab.current")).toContainText("list.h");
  await expect(page.locator("footer .location")).toContainText("Ln 2");
  await page.keyboard.press("End");
  await page.keyboard.type(" // here");
  await expect(side(page, "list.h").locator(".cm-content")).toContainText(
    "int list_size(void); // here",
  );
  await expect(side(page, "list.c").locator(".cm-content")).not.toContainText(
    "here",
  );

  // Another file takes the place of the one in use.
  await openFile(page, "main.c");
  await expect(sides(page)).toHaveText(["list.c", "main.c"]);
  await page.keyboard.press("F8");
  await expect(page.locator(".terminal")).toContainText("3 items");
  // A definition in the other file is shown there.
  await side(page, "main.c")
    .getByText("list_size", { exact: true })
    .click({ modifiers: ["Control"] });
  await expect(sides(page)).toHaveText(["list.c", "main.c"]);
  await expect(page.locator(".tab.current")).toContainText("list.c");
  await expect(page.locator("footer .location")).toContainText("Ln 2");

  await page.waitForTimeout(500);
  await page.reload();
  await expect(sides(page)).toHaveText(["list.c", "main.c"]);
  await side(page, "list.c")
    .getByRole("button", { name: "Close this side" })
    .click();
  await expect(sides(page)).toHaveCount(0);
  await expect(page.locator(".tab.current")).toContainText("main.c");
  await expect(page.locator(".tab")).toHaveCount(4);
});

test("opens beside from a menu and by dragging a tab", async ({ page }) => {
  await openFiles(page);
  await page
    .locator(".file-row")
    .getByText("notes.md")
    .click({ button: "right" });
  await page.getByRole("menuitem", { name: "Open beside" }).click();
  await expect(sides(page)).toHaveText(["list.c", "notes.md"]);
  await expect(
    side(page, "notes.md").getByRole("heading", { name: "Notes" }),
  ).toBeVisible();

  await openFile(page, "main.c");
  await expect(sides(page)).toHaveText(["list.c", "main.c"]);
  await page
    .locator(".tab", { hasText: "notes.md" })
    .dragTo(side(page, "list.c"));
  await expect(sides(page)).toHaveText(["notes.md", "main.c"]);
  await expect(page.locator("[data-drop]")).toHaveCount(0);

  // The divider also moves with the keyboard.
  const width = async () => (await side(page, "notes.md").boundingBox())!.width;
  const before = await width();
  const divider = page.getByRole("separator", {
    name: "Width of the two files",
  });
  await divider.press("ArrowRight");
  expect(await width()).toBeGreaterThan(before);
  await divider.dblclick();
  expect(Math.abs((await width()) - before)).toBeLessThan(2);

  // There is no room for two on a narrow screen, but they are remembered.
  await page.setViewportSize({ width: 700, height: 800 });
  await expect(sides(page)).toHaveCount(0);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(sides(page)).toHaveText(["notes.md", "main.c"]);
});

test("a notebook and a program work side by side", async ({ page }) => {
  await openFiles(page);
  await page.getByRole("button", { name: "File", exact: true }).click();
  await page.getByRole("menuitem", { name: "New notebook" }).click();
  await page.getByRole("dialog").getByRole("button").last().click();
  const setup = page.getByRole("dialog");
  if (await setup.isVisible()) await page.keyboard.press("Escape");
  const notebook = page.locator(".side-file", {
    has: page.locator(".notebook"),
  });
  await expect(page.locator(".notebook")).toBeVisible();
  await page.keyboard.press("Shift+F4");
  await expect(sides(page)).toHaveCount(2);
  await side(page, "list.c").locator(".cm-content").click();
  await expect(page.locator(".tab.current")).toContainText("list.c");
  // From the program straight into a cell.
  const cell = notebook.locator(".cm-content").first();
  await cell.click();
  await page.keyboard.press("Control+a");
  await page.keyboard.type('printf("%d", 6 * 7);');
  await page.keyboard.press("Control+Enter");
  await expect(notebook.locator(".output").first()).toContainText("42");
  await expect(side(page, "list.c").locator(".cm-content")).toContainText(
    "return 3;",
  );
});
