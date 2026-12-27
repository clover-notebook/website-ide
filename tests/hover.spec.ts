import { expect, test, type Page } from "@playwright/test";
import { strToU8, zipSync } from "fflate";

async function openFiles(page: Page, files: Record<string, string>) {
  page.on("pageerror", (error) => {
    throw error;
  });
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
  await page.locator(".file-row").getByText(Object.keys(files)[0]).click();
  await expect(page.locator(".cm-content")).toContainText("main");
}
const info = (page: Page) => page.locator(".cm-hover-info");
// Rests the pointer on a word of the code.
async function point(page: Page, name: string, which = 0) {
  await page.mouse.move(5, 5);
  await expect(info(page)).toHaveCount(0);
  const place = await page.locator(".cm-content").evaluate(
    (content, [name, which]) => {
      const pattern = new RegExp(`\\b${name}\\b`, "g");
      const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
      const found: DOMRect[] = [];
      for (let node; (node = walker.nextNode());)
        for (const { index } of node.textContent!.matchAll(pattern)) {
          const range = document.createRange();
          range.setStart(node, index);
          range.setEnd(node, index + name.length);
          found.push(range.getBoundingClientRect());
        }
      const { x, y, width, height } = found[which];
      return { x: x + width / 2, y: y + height / 2 };
    },
    [name, which] as const,
  );
  await page.mouse.move(place.x, place.y, { steps: 3 });
}

test("shows what a name is, with its comment", async ({ page }) => {
  await openFiles(page, {
    "main.c": `#include <string.h>
#include "cJSON.h"
#include "list.h"
int main(void) {
  int width = 3, height = 4;
  cJSON_Delete(cJSON_Parse("[]"));
  return add(strlen("a")) + height;
}
`,
    "list.h": "/** Adds a <b>value</b>. */\nint add(int value);\n",
  });
  await point(page, "add");
  await expect(info(page).locator(".code")).toHaveText("int add(int value);");
  await expect(info(page).locator("p")).toHaveText("Adds a <b>value</b>.");
  await expect(info(page).locator("small")).toHaveText("list.h");
  await point(page, "strlen");
  await expect(info(page)).toHaveText("size_t strlen(const char *)");
  await point(page, "height", 1);
  await expect(info(page)).toHaveText("int height");
  // Libraries explain their functions too.
  await point(page, "cJSON_Delete");
  await expect(info(page).locator(".code")).toHaveText(
    "void cJSON_Delete(cJSON *item)",
  );
  await expect(info(page).locator("p")).toContainText("Delete a cJSON entity");

  await page.keyboard.press("Control+,");
  await page.getByText("Information on hover").click();
  await page.keyboard.press("Escape");
  await point(page, "add");
  await page.waitForTimeout(1000);
  await expect(info(page)).toHaveCount(0);
});

test("knows the types of C++ that the code leaves out", async ({ page }) => {
  await openFiles(page, {
    "main.cpp": `#include <vector>
#include <string>
int main() {
  std::vector<std::string> words{"a"};
  auto word = words.at(0);
  return word.size();
}
`,
  });
  await point(page, "word");
  await expect(info(page).locator(".code")).toContainText(/ word$/);
  await expect(info(page).locator(".code")).not.toContainText("auto");
  await point(page, "size");
  await expect(info(page).locator(".code")).toContainText("size() const");
});

test("shows the value while the debugger is stopped", async ({ page }) => {
  await openFiles(page, {
    "main.c": `#include <stdio.h>
int main(void) {
  int total = 40;
  total += 2;
  printf("%d", total);
}
`,
  });
  await page.locator(".cm-content").getByText("printf").click();
  await page.keyboard.press("F9");
  await page.keyboard.press("Control+F8");
  await expect(page.locator(".cm-playback")).toBeVisible();
  await point(page, "total", 1);
  await expect(info(page).locator(".value")).toHaveText("42");
  await expect(info(page).locator(".code")).toHaveText("int total = 40;");
});
