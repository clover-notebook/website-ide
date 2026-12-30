import { expect, test, type Page } from "@playwright/test";
import { openExamples } from "./examples";

const steps = (indent: string, count: number) =>
  Array.from(
    { length: count },
    (_, i) => `${indent}total += ${i}; // step ${i}`,
  ).join("\n");
const program = `#include <stdio.h>

int add_up(int count) {
    int total = 0;
    for (int i = 0; i < count; i++) {
${steps("        ", 60)}
    }
${steps("    ", 60)}
    return total;
}

int main(void) {
${steps("    ", 60).replaceAll("total", "int t; t")}
}
`;

async function openFile(page: Page, name: string, text: string) {
  await openExamples(page);
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name, mimeType: "text/plain", buffer: Buffer.from(text) });
  await expect(page.locator(".tab.current")).toContainText(name);
}
const kept = (page: Page) => page.locator(".cm-first-line");
const code = (page: Page) => page.locator(".cm-first-line > :last-child");
const scroll = (page: Page, selector: string, lines: number) =>
  page.locator(selector).evaluate((element, lines) => {
    const line = document.querySelector(".cm-line")!.getBoundingClientRect();
    element.scrollTop = lines * line.height;
  }, lines);
const caretLine = (page: Page) =>
  page.locator(".cm-lineNumbers .cm-activeLineGutter").textContent();

test("the function and the loop stay at the top of a file", async ({
  page,
}) => {
  await openFile(page, "long.c", program);
  await expect(kept(page)).toHaveCount(0);
  await scroll(page, ".cm-scroller", 30);
  await expect(code(page)).toHaveText([
    "int add_up(int count) {",
    "    for (int i = 0; i < count; i++) {",
  ]);
  // Exactly where the code and the line numbers are.
  const x = (selector: string, words: string) =>
    page
      .locator(selector)
      .filter({ hasText: words })
      .first()
      .evaluate((element) => {
        const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        const range = document.createRange();
        range.selectNodeContents(texts.nextNode()!);
        return range.getBoundingClientRect().left;
      });
  // They are drawn again once their colors are known, so one can be gone by now.
  await expect
    .poll(async () =>
      Math.abs(
        (await x(".cm-first-line > :last-child", "for")) -
          (await x(".cm-line", "step 30")),
      ),
    )
    .toBeLessThan(0.5);
  const right = (selector: string) =>
    page
      .locator(selector)
      .last()
      .evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return range.getBoundingClientRect().right;
      });
  await expect
    .poll(async () =>
      Math.abs(
        (await right(".cm-first-line > :first-child")) -
          (await right(".cm-lineNumbers .cm-gutterElement")),
      ),
    )
    .toBeLessThan(0.5);

  await scroll(page, ".cm-scroller", 80);
  await expect(code(page)).toHaveText(["int add_up(int count) {"]);
  await scroll(page, ".cm-scroller", 140);
  await expect(code(page)).toHaveText(["int main(void) {"]);

  // The mouse wheel works on them, and a click goes there and back.
  await scroll(page, ".cm-scroller", 30);
  await expect(kept(page)).toHaveCount(2);
  // Not hover(): when they are drawn again meanwhile, it scrolls to look for them.
  const { x: left, y: top } = (await kept(page).last().boundingBox())!;
  await page.mouse.move(left + 200, top + 5);
  await page.mouse.wheel(0, 200);
  await expect
    .poll(() => page.locator(".cm-scroller").evaluate((e) => e.scrollTop))
    .toBeGreaterThan(750);
  await kept(page).last().click();
  await expect.poll(() => caretLine(page)).toBe("5");
  await expect(page.locator(".cm-content")).toBeFocused();
  await expect(code(page)).toHaveText(["int add_up(int count) {"]);
});

test("the cursor never moves behind the first lines", async ({ page }) => {
  await openFile(page, "long.c", program);
  await scroll(page, ".cm-scroller", 40);
  await expect(kept(page)).toHaveCount(2);
  await page.locator(".cm-line", { hasText: "step 45" }).click();
  for (let i = 0; i < 20; i++) await page.keyboard.press("ArrowUp");
  await expect
    .poll(async () => {
      const last = await kept(page).last().boundingBox();
      const cursor = await page.locator(".cm-cursor-primary").boundingBox();
      return last && cursor ? cursor.y - last.y - last.height : -Infinity;
    })
    .toBeGreaterThan(-1);
  await page.keyboard.type("x");
  await expect(page.locator(".cm-activeLine")).toContainText("x");
});

test("they stay in a long notebook cell, and can be turned off", async ({
  page,
}) => {
  const cells = [
    { kind: "code", source: "int before = 1;" },
    { kind: "declarations", source: program.split("\nint main")[0] },
    { kind: "code", source: "int after = 2;" },
  ];
  await openFile(
    page,
    "long.ccnb",
    JSON.stringify({ format: "clover-c-notebook", version: 1, cells }),
  );
  await expect(page.locator(".cm-editor").nth(1)).toBeVisible();
  await expect(kept(page)).toHaveCount(0);
  await scroll(page, ".notebook-scroll", 45);
  await expect(code(page)).toHaveText([
    "int add_up(int count) {",
    "    for (int i = 0; i < count; i++) {",
  ]);
  const top = (selector: string) =>
    page
      .locator(selector)
      .first()
      .evaluate((element) => element.getBoundingClientRect().top);
  await expect
    .poll(async () =>
      Math.abs((await top(".cm-first-line")) - (await top(".notebook-scroll"))),
    )
    .toBeLessThan(0.5);

  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByLabel("First lines stay at the top").uncheck();
  await page.keyboard.press("Escape");
  await expect(kept(page)).toHaveCount(0);
});
