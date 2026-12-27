import { expect, test } from "@playwright/test";
import { openExamples } from "./examples";

const file = (name: string, text: string) => ({
  name,
  mimeType: "text/plain",
  buffer: Buffer.from(text),
});

test("F4 goes to the header of a source file and back", async ({ page }) => {
  await openExamples(page);
  await page
    .locator('input[type="file"]')
    .setInputFiles([
      file("stack.h", "int push(int);\n"),
      file("stack.c", '#include "stack.h"\nint push(int x) { return x; }\n'),
      file("alone.c", "int alone;\n"),
      file("notes.txt", "Notes\n"),
    ]);
  const tab = page.locator(".tab.current");
  const code = page.locator(".cm-content").first();
  const open = (name: string) =>
    page.locator(".file-row").filter({ hasText: name }).click();
  await open("stack.c");
  await code.locator(".cm-line").nth(1).click();
  await page.keyboard.press("F4");
  await expect(tab).toContainText("stack.h");
  await expect(code).toBeFocused();
  await page.keyboard.press("F4");
  await expect(tab).toContainText("stack.c");
  await expect(page.locator(".location")).toContainText("Ln 2");

  await open("alone.c");
  await page.keyboard.press("F4");
  await expect(
    page.getByText("No header here has the name of this file."),
  ).toBeVisible();
  await expect(tab).toContainText("alone.c");

  await open("notes.txt");
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(
    page.getByRole("menuitem", { name: "Switch between source and header" }),
  ).toBeDisabled();
});
