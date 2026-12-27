import { expect, test, type Page } from "@playwright/test";
import { openExamples } from "./examples";

const place = (page: Page) => page.locator(".location");
const tab = (page: Page) => page.locator(".tab.current");

test("go back after jumps to definitions and files, and forward again", async ({
  page,
}) => {
  await openExamples(page);
  await page.locator('input[type="file"]').setInputFiles([
    {
      name: "twice.c",
      mimeType: "text/plain",
      buffer: Buffer.from(
        "// A comment.\nint twice(int x) { return 2 * x; }\n",
      ),
    },
    {
      name: "client.c",
      mimeType: "text/plain",
      buffer: Buffer.from(
        "int twice(int x);\n\nint main(void) {\n  int n = 2;\n  return twice(n);\n}\n",
      ),
    },
  ]);
  await page.locator(".file-row").filter({ hasText: "client.c" }).click();
  const code = page.locator(".cm-content").first();
  await code
    .locator(".cm-line")
    .nth(4)
    .getByText("twice", { exact: true })
    .click({ modifiers: ["Control"] });
  await expect(tab(page)).toContainText("twice.c");
  await expect(place(page)).toContainText("Ln 2, Col 10");

  await page.keyboard.press("Control+F12");
  await expect(tab(page)).toContainText("client.c");
  await expect(place(page)).toContainText("Ln 5");
  await expect(code).toBeFocused();
  await page.keyboard.press("Control+Shift+F12");
  await expect(tab(page)).toContainText("twice.c");
  await expect(place(page)).toContainText("Ln 2");

  // The line is found again after it moved.
  await page.keyboard.press("Control+F12");
  await page.keyboard.press("F12");
  await expect(tab(page)).toContainText("twice.c");
  await page.locator(".file-row").filter({ hasText: "client.c" }).click();
  await expect(tab(page)).toContainText("client.c");
  await code.click();
  await page.keyboard.press("Control+Home");
  await page.keyboard.insertText("// New.\n// New.\n");
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByRole("menuitem", { name: "Go back" }).click();
  await expect(tab(page)).toContainText("twice.c");
  await page.keyboard.press("Control+F12");
  await expect(tab(page)).toContainText("client.c");
  await expect(place(page)).toContainText("Ln 7");
});
