import { expect, test, type Page } from "@playwright/test";

async function openFile(page: Page, name: string, text: string) {
  page.on("pageerror", (error) => {
    throw error;
  });
  await page.goto("./");
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name, mimeType: "text/plain", buffer: Buffer.from(text) });
  await expect(page.locator(".cm-content")).toContainText("main");
}

test("fixes problems from the panel, one after another", async ({ page }) => {
  await openFile(
    page,
    "broken.c",
    `int main(void) {
  long big = 3
  printf("%d", big);
}
`,
  );
  await page.getByTitle("Run (F8)").click();
  await page.getByRole("button", { name: "Insert ;" }).click();
  const code = page.locator(".cm-content");
  await expect(code).toContainText("long big = 3;");
  // Clang only looks at the rest once it understands the program.
  await page.getByRole("button", { name: "Add #include <stdio.h>" }).click();
  await expect(code).toContainText("#include <stdio.h>");
  await page.getByRole("button", { name: "Change %d to %ld" }).click();
  await expect(code).toContainText('printf("%ld", big);');
  await expect(page.locator(".problems")).toContainText("No problems reported");
  await expect(page.locator(".problems")).not.toContainText("fix-it");
  // Each is one step to take back.
  await code.click();
  await page.keyboard.press("Control+z");
  await expect(code).toContainText('printf("%d", big);');
});

test("fixes the problem at the caret with a key, from its message and from the menu", async ({
  page,
}) => {
  await openFile(
    page,
    "broken.c",
    `#include <stdio.h>
int main(void) {
  int number = 3;
  if (number = 4)
    return 0;
  printf("%s", number);
  scanf("%d", number);
}
`,
  );
  await page.getByTitle("Run (F8)").click();
  const mark = (text: string) =>
    page.locator(".cm-lintRange").getByText(text, { exact: true });
  await expect(mark("=").first()).toBeVisible();
  const line = (text: string) => page.locator(".cm-line", { hasText: text });
  // Beside the message at the end of the line.
  await line("if (number").click({ position: { x: 30, y: 8 } });
  await page.keyboard.press("Control+.");
  await expect(line("if (number")).toHaveText("  if (number == 4)");

  const fix = page.getByRole("button", { name: "Change number to &number" });
  // New marks after the last fix close a message that is open.
  await expect(async () => {
    await page.mouse.move(5, 5);
    await line("scanf").locator(".cm-lintRange").first().hover();
    await fix.click({ timeout: 2000 });
  }).toPass();
  await expect(line("scanf")).toHaveText('  scanf("%d", &number);');

  await line("printf").locator(".cm-lintRange").first().click({
    button: "right",
  });
  await page.getByRole("menuitem", { name: "Change %s to %d" }).click();
  await expect(line("printf")).toHaveText('  printf("%d", number);');
});
