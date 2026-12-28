import { expect, test } from "@playwright/test";
import { strToU8, zipSync } from "fflate";

test.describe.configure({ timeout: 120_000 });

const files = {
  "café.c": `#include "données/wavé.h"
#include <stdio.h>
int main(void) {
  int size = height(3);
  printf("high %d %s\\n", size, __FILE__);
}
`,
  "données/wavé.h": "int height(int);\n",
  "données/wavé.c": `#include "wavé.h"
int height(int x) {
  int twice = x * 2;
  return twice;
}
`,
};

test("a program with accents in the names of its files runs and stops in the debugger", async ({
  page,
}) => {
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
  await page.getByTitle("café.c", { exact: true }).first().click();
  await expect(page.locator(".tab.current")).toContainText("café.c");
  const number = page
    .locator(".cm-lineNumbers .cm-gutterElement")
    .filter({ hasText: /^4$/ });
  const row = (await number.boundingBox())!;
  const gutter = (await page.locator(".cm-stops").boundingBox())!;
  await page.mouse.click(gutter.x + gutter.width / 2, row.y + row.height / 2);
  await page.locator(".top").getByRole("button", { name: "Debug" }).click();
  const place = page
    .getByRole("group", { name: "Debugger" })
    .getByRole("status");
  await expect(place).toContainText("café.c:4", { timeout: 60_000 });
  await page.keyboard.press("F7");
  await expect(place).toContainText("wavé.c:3");
  await expect(page.locator(".tab.current")).toContainText("wavé.c");
  await page.keyboard.press("F8");
  await expect(page.locator(".console")).toContainText("high 6 café.c");
});
