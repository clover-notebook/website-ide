import { expect, test, type Page } from "@playwright/test";
import { strToU8, zipSync } from "fflate";

test.describe.configure({ timeout: 120_000 });
const slow = { timeout: 60_000 };

async function play(page: Page, source: string) {
  await page.goto("./");
  await page.locator('input[type="file"]').setInputFiles({
    name: "project.zip",
    mimeType: "application/zip",
    buffer: Buffer.from(
      zipSync({ "main.c": strToU8(source), "notes.txt": strToU8("") }),
    ),
  });
  await page.getByRole("button", { name: "Open new workspace" }).click();
  await page
    .locator(".file-row")
    .filter({ has: page.getByTitle("main.c", { exact: true }) })
    .click();
  await page.locator('[aria-label="Run options"]').click();
  await page.getByRole("menuitem", { name: "Play with numbers" }).click();
}
const number = (page: Page, line: number, index = 0) =>
  page.getByRole("slider", { name: `Number in line ${line}` }).nth(index);
const result = (page: Page) => page.locator(".knobs-result");

test("a dragged number changes what the program shows and can be kept", async ({
  page,
}) => {
  await play(
    page,
    `#include <stdio.h>
#define SCALE 2.5
int list[3];
int main(void) {
  printf("%zu %.1f", sizeof list / sizeof *list, SCALE * 2);
}
`,
  );
  await expect(result(page)).toHaveText("3 5.0", slow);
  const keep = page.getByRole("button", { name: "Keep these numbers" });
  await expect(keep).toBeDisabled();

  const box = (await number(page, 2).boundingBox())!;
  const [x, y] = [box.x + 6, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 20, y, { steps: 5 });
  await page.mouse.up();
  await expect(number(page, 2)).toHaveText("3.0");
  await expect(result(page)).toHaveText("3 6.0");

  // The size of an array needs another build.
  await number(page, 3).press("ArrowUp");
  await expect(result(page)).toHaveText("4 6.0");

  await number(page, 2).dblclick();
  await expect(number(page, 2)).toHaveText("2.5");
  await expect(result(page)).toHaveText("4 5.0");

  await keep.click();
  await expect(page.locator(".cm-content")).toContainText("int list[4];");
  await expect(page.locator(".cm-content")).toContainText("#define SCALE 2.5");
});

test("a program with a window goes on with the new number", async ({
  page,
}) => {
  await play(
    page,
    `#include "raylib.h"
int main(void) {
  InitWindow(100, 100, "Square");
  while (!WindowShouldClose()) {
    BeginDrawing();
    ClearBackground((Color){0, 0, 0, 255});
    DrawRectangle(0, 0, 100, 100, (Color){10, 0, 0, 255});
    EndDrawing();
  }
}
`,
  );
  const red = () =>
    page
      .locator(".knobs-result canvas")
      .evaluate(
        (canvas: HTMLCanvasElement) =>
          canvas.getContext("2d")!.getImageData(50, 50, 1, 1).data[0],
      );
  await expect.poll(red, slow).toBe(10);
  await number(page, 7, 4).press("PageUp");
  await expect.poll(red).toBe(20);
});

test("a mistake in the program shows its line", async ({ page }) => {
  await play(page, "int main(void) {\n  return nothing + 1;\n}\n");
  await expect(result(page).getByRole("alert")).toContainText(
    "main.c:2:",
    slow,
  );
});
