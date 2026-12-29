import { expect, test, type Page } from "@playwright/test";
import { openExamples } from "./examples";

const mode = (page: Page) => page.locator(".vim-mode");
const tab = (page: Page) => page.locator(".tab.current");
const place = (page: Page) => page.locator(".location");
const code = (page: Page) => page.locator(".cm-content").first();
const text = (page: Page) => async () =>
  (
    await page
      .locator(".cm-content")
      .first()
      .locator(".cm-line")
      .allTextContents()
  ).join("\n");
const file = (name: string, content: string) => ({
  name,
  mimeType: "text/plain",
  buffer: Buffer.from(content),
});

async function turnOn(page: Page) {
  await page.keyboard.press("Control+,");
  await page.getByRole("checkbox", { name: /Vim controls/ }).check();
  await page.getByRole("button", { name: "Done", exact: true }).click();
}
// Opens a program with the caret at its start, in normal mode.
async function start(page: Page, source: string) {
  await openExamples(page);
  await page
    .locator('input[type="file"]')
    .setInputFiles([
      file("list.h", "int length(void);\n"),
      file("work.c", source),
    ]);
  await page.locator(".file-row").filter({ hasText: "work.c" }).click();
  await turnOn(page);
  await expect(page.locator(".vim-keys")).toBeVisible();
  await code(page).focus();
  await page.keyboard.type("gg0");
  await expect(mode(page)).toHaveText("NORMAL");
}
const keys = (page: Page, text: string) => page.keyboard.type(text);
const press = (page: Page, key: string) => page.keyboard.press(key);

test("Vim's modes, commands and undo work in a file", async ({ page }) => {
  await start(page, "one two three\nfour\nfive\n");
  await keys(page, "dw");
  await expect.poll(text(page)).toBe("two three\nfour\nfive\n");
  await keys(page, "x.");
  await expect.poll(text(page)).toBe("o three\nfour\nfive\n");
  // Each command is one step, also right after another.
  await keys(page, "u");
  await expect.poll(text(page)).toBe("wo three\nfour\nfive\n");
  await keys(page, "2u");
  await expect.poll(text(page)).toBe("one two three\nfour\nfive\n");

  // Everything typed until Escape is one step, with its new lines.
  await keys(page, "cc");
  await expect(mode(page)).toHaveText("INSERT");
  await keys(page, "a;");
  await press(page, "Enter");
  await keys(page, "b;");
  // The editor's own history starts a new step after a pause.
  await page.waitForTimeout(700);
  await press(page, "Enter");
  await keys(page, "c;");
  await press(page, "Escape");
  await expect(mode(page)).toHaveText("NORMAL");
  await expect.poll(text(page)).toBe("a;\nb;\nc;\nfour\nfive\n");
  await keys(page, "u");
  await expect.poll(text(page)).toBe("one two three\nfour\nfive\n");
  await press(page, "Control+r");
  await expect.poll(text(page)).toBe("a;\nb;\nc;\nfour\nfive\n");
  await keys(page, "u");

  await keys(page, "Vj");
  await expect(mode(page)).toHaveText("VISUAL LINE");
  await keys(page, "d");
  await expect.poll(text(page)).toBe("five\n");
  await keys(page, "p");
  await expect.poll(text(page)).toBe("five\none two three\nfour\n");
  await keys(page, ":%s/o/0/g");
  await press(page, "Enter");
  await expect.poll(text(page)).toBe("five\n0ne tw0 three\nf0ur\n");

  // Tab goes along jumps here and never indents.
  await press(page, "Tab");
  await press(page, "Shift+Tab");
  await expect.poll(text(page)).toBe("five\n0ne tw0 three\nf0ur\n");

  await turnOff(page);
  await code(page).click();
  await press(page, "Control+Home");
  await keys(page, "x");
  await expect.poll(text(page)).toBe("xfive\n0ne tw0 three\nf0ur\n");
});
async function turnOff(page: Page) {
  await page.keyboard.press("Control+,");
  await page.getByRole("checkbox", { name: /Vim controls/ }).uncheck();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(mode(page)).toHaveCount(0);
}

test("Vim edits blocks, columns and comments as Vim does", async ({ page }) => {
  await start(page, "if (a) {\n    b;\n    c;\n}\nd;\n");
  // The braces keep their lines.
  await keys(page, "jci{");
  await expect(mode(page)).toHaveText("INSERT");
  await keys(page, "x;");
  await press(page, "Escape");
  await expect.poll(text(page)).toBe("if (a) {\n    x;\n}\nd;\n");
  await keys(page, "u");
  await keys(page, "vi{d");
  await expect.poll(text(page)).toBe("if (a) {\n}\nd;\n");

  // Undo from the keyboard of Clover must not end in visual mode.
  await press(page, "Control+z");
  await expect.poll(text(page)).toBe("if (a) {\n    b;\n    c;\n}\nd;\n");
  await expect(mode(page)).toHaveText("NORMAL");

  await keys(page, "gg");
  await press(page, "Control+v");
  await expect(mode(page)).toHaveText("VISUAL BLOCK");
  await keys(page, "jjI//");
  await press(page, "Escape");
  await expect.poll(text(page)).toBe("//if (a) {\n//    b;\n//    c;\n}\nd;\n");
  await keys(page, "u");
  await expect.poll(text(page)).toBe("if (a) {\n    b;\n    c;\n}\nd;\n");

  await keys(page, "jVjgc");
  await expect.poll(text(page)).toContain("    // b;\n    // c;\n");
  await expect(mode(page)).toHaveText("NORMAL");
});

test(":q and :q! close a tab and keep every change", async ({ page }) => {
  await start(page, "int a;\n");
  await keys(page, "Aedited");
  await press(page, "Escape");
  await keys(page, ":q!");
  await press(page, "Enter");
  await expect(page.locator(".tab", { hasText: "work.c" })).toHaveCount(0);
  await expect(page.getByText("Your changes are kept.")).toBeVisible();
  // The keyboard goes on in the file that is open now.
  await expect(page.locator(".cm-content:focus")).toHaveCount(1);
  await keys(page, ":e work.c");
  await press(page, "Enter");
  await expect(tab(page)).toContainText("work.c");
  await expect.poll(text(page)).toBe("int a;edited\n");
  await expect(code(page)).toBeFocused();

  await keys(page, "ihere");
  await press(page, "Escape");
  await keys(page, "ZZ");
  await expect(page.locator(".tab", { hasText: "work.c" })).toHaveCount(0);
  await expect(page.getByText("Saved locally")).toBeVisible();
  await page.reload();
  await page.locator(".file-row").filter({ hasText: "work.c" }).click();
  await expect.poll(text(page)).toBe("int a;editehered\n");

  await code(page).focus();
  await expect(page.locator(".vim-keys")).toBeVisible();
  await keys(page, ":qa");
  await press(page, "Enter");
  await expect(page.locator(".tab")).toHaveCount(0);
  await expect(page.locator(".file-row", { hasText: "work.c" })).toBeVisible();
});

test("jumps, tabs and included files work from the keyboard", async ({
  page,
}) => {
  await start(
    page,
    '#include "list.h"\nint twice(int x) {\n    return 2 * x;\n}\nint main(void) {\n    return twice(2);\n}\n',
  );
  await keys(page, "G6Gfwgd");
  await expect(place(page)).toContainText("Ln 2, Col 5");
  await press(page, "Control+o");
  await expect(place(page)).toContainText("Ln 6");
  await press(page, "Tab");
  await expect(place(page)).toContainText("Ln 2");

  // A closed fold counts as one line.
  await keys(page, "zcj");
  await expect(place(page)).toContainText("Ln 5");
  await keys(page, "k");
  await expect(place(page)).toContainText("Ln 2");
  await keys(page, "za");
  await keys(page, "j");
  await expect(place(page)).toContainText("Ln 3");

  await keys(page, "gggf");
  await expect(tab(page)).toContainText("list.h");
  await expect(code(page)).toBeFocused();
  await press(page, "Control+o");
  await expect(tab(page)).toContainText("work.c");
  await keys(page, "gT");
  await expect(tab(page)).toContainText("list.h");
  await keys(page, "gt");
  await expect(tab(page)).toContainText("work.c");

  await keys(page, ":vs list.h");
  await press(page, "Enter");
  await expect(page.locator(".cm-content:visible")).toHaveCount(2);
  await keys(page, ":on");
  await press(page, "Enter");
  await expect(page.locator(".cm-content:visible")).toHaveCount(1);

  await keys(page, ":help");
  await press(page, "Enter");
  await expect(
    page.getByRole("dialog", { name: "Vim controls" }),
  ).toBeVisible();
});

test("Vim works in the cells of a notebook", async ({ page }) => {
  await openExamples(page);
  await turnOn(page);
  const cells = page.locator(".cell:not(.md)");
  await cells.nth(0).locator(".cm-content").click();
  await expect(mode(page)).toHaveText("NORMAL");
  await keys(page, "Gj");
  await expect(cells.nth(1).locator(".cm-content")).toBeFocused();
  await expect(place(page)).toContainText("Ln 1,");
  await keys(page, "k");
  await expect(cells.nth(0).locator(".cm-content")).toBeFocused();

  await keys(page, "ggcG");
  await expect(mode(page)).toHaveText("INSERT");
  await keys(page, 'printf("from vim\\n");');
  await press(page, "Control+Enter");
  await expect(cells.nth(0).locator(".output")).toContainText("from vim");
  await expect(mode(page)).toHaveText("INSERT");
  await press(page, "Escape");
  await press(page, "Shift+Enter");
  await expect(cells.nth(1).locator(".cm-content")).toBeFocused();
  await expect(mode(page)).toHaveText("NORMAL");
});

test("a page that closes while Ctrl is down in an editor asks first", async ({
  page,
}) => {
  await start(page, "int a;\n");
  const asked: string[] = [];
  page.on("dialog", (dialog) => {
    asked.push(dialog.type());
    void dialog.dismiss();
  });
  await keys(page, "i");
  await page.keyboard.down("Control");
  await page.close({ runBeforeUnload: true });
  await expect.poll(() => asked).toEqual(["beforeunload"]);
  await page.keyboard.up("Control");
  await page.close({ runBeforeUnload: true });
  await expect.poll(() => page.isClosed()).toBe(true);
  expect(asked).toHaveLength(1);
});

test.describe("without a connection", () => {
  test.use({ serviceWorkers: "block" });
  test("the editor stays usable and says that Vim is missing", async ({
    page,
  }) => {
    await page.route(/on-demand\/engine-.*\.js/, (route) => route.abort());
    await openExamples(page);
    await page.locator(".file-row").filter({ hasText: "main.c" }).click();
    await turnOn(page);
    await expect(
      page.getByText("The Vim controls could not be downloaded."),
    ).toBeVisible();
    await expect(mode(page)).toHaveCount(0);
    await code(page).focus();
    await press(page, "Control+Home");
    await keys(page, "zz");
    await expect.poll(text(page)).toContain("zz#include");

    await page.unroute(/on-demand\/engine-.*\.js/);
    await turnOff(page);
    await turnOn(page);
    await expect(page.locator(".vim-keys")).toBeVisible();
    await expect(mode(page)).toHaveText("NORMAL");
  });
});
