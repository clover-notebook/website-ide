import { test, expect, type Page } from "@playwright/test";
import { openExamples } from "./examples";

async function write(page: Page, code: string) {
  await page.locator(".cm-content").first().click();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText(code);
}
const list = (page: Page) => page.locator(".cm-tooltip-autocomplete");
// The rows from top to bottom, with "—" for a visible line.
const rows = (page: Page) =>
  list(page)
    .locator("ul > *")
    .evaluateAll((items) =>
      items
        .filter((item) => getComputedStyle(item).display !== "none")
        .map(
          (item) =>
            item.querySelector(".cm-completionLabel")?.textContent ?? "—",
        ),
    );

test("names of the project are above a line, and libraries and the language below", async ({
  page,
}) => {
  await openExamples(page);
  await page.locator(".tab").getByText("main.c").click();
  await write(
    page,
    `#include <stdio.h>
typedef struct hey { int a; } sta_hey;
int main(void) {
  sta_hey my_stack;
  `,
  );
  await page.keyboard.type("st");
  await expect(list(page)).toContainText("strlen");
  const shown = await rows(page);
  expect(shown.slice(0, 3).sort()).toEqual(["my_stack", "sta_hey", "—"].sort());
  expect(shown[2]).toBe("—");
  expect(shown.filter((row) => row === "—")).toHaveLength(1);
  expect(shown).toContain("struct");

  // The arrow keys pass over the line.
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(
    list(page).locator("[aria-selected] .cm-completionLabel"),
  ).toHaveText(shown[3]);

  // With only one of the two groups, there is nothing to separate.
  await page.keyboard.type("a_h");
  await expect.poll(() => rows(page)).toEqual(["sta_hey"]);
  await page.keyboard.press("Escape");
  await page.keyboard.type(" mall");
  await expect(list(page)).toContainText("malloc");
  expect(await rows(page)).not.toContain("—");
});

test("a complete word stays selected below longer names of the project", async ({
  page,
}) => {
  await openExamples(page);
  await page.locator(".tab").getByText("main.c").click();
  await write(page, "int else_count;\nint main(void) {\n  if (1) ; ");
  const selected = list(page).locator("[aria-selected] .cm-completionLabel");
  await page.keyboard.type("els");
  await expect(selected).toHaveText("else_count");
  await page.keyboard.type("e");
  await expect(selected).toHaveText("else");
  expect((await rows(page)).slice(0, 2)).toEqual(["else_count", "—"]);
  await page.keyboard.type("_");
  await expect(selected).toHaveText("else_count");
});

test("a long list has one line, wherever it is scrolled to", async ({
  page,
}) => {
  await openExamples(page);
  await page.locator(".tab").getByText("main.c").click();
  const many = Array.from({ length: 150 }, (_, i) => `int s_${i};`).join("\n");
  await write(page, many + "\nint main(void) {\n  ");
  await page.keyboard.type("s_");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Control+Space");
  await expect(list(page)).toContainText("s_0");
  let seen = false;
  for (let i = 0; i < 45; i++) {
    await page.keyboard.press("PageDown");
    const shown = await rows(page);
    const line = shown.indexOf("—");
    expect(shown.lastIndexOf("—")).toBe(line);
    if (line >= 0) {
      seen = true;
      expect(shown[line - 1]).toMatch(/^s_/);
      expect(shown[line + 1]).not.toMatch(/^s_/);
    }
  }
  expect(seen).toBe(true);
});

test("C++ and the cells of a notebook separate them too, also on Ctrl+Space", async ({
  page,
}) => {
  await openExamples(page);
  await page.locator('input[type="file"]').setInputFiles({
    name: "shapes.cpp",
    mimeType: "text/plain",
    buffer: Buffer.from("x"),
  });
  await expect(page.locator(".tab.current")).toContainText("shapes.cpp");
  await write(
    page,
    `#include <vector>
using namespace std;
class Vehicle {};
int main() {
  vector<int> velocity;
  `,
  );
  await page.keyboard.type("ve");
  await expect(list(page)).toContainText("vector");
  const typed = await rows(page);
  expect(typed.slice(0, 2).sort()).toEqual(["Vehicle", "velocity"]);
  expect(typed[2]).toBe("—");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+Space");
  await expect(list(page)).toContainText("vector<int>");
  expect((await rows(page)).indexOf("—")).toBe(2);

  await page.locator('input[type="file"]').setInputFiles({
    name: "cells.ccnb",
    mimeType: "text/plain",
    buffer: Buffer.from(
      JSON.stringify({
        format: "clover-c-notebook",
        version: 1,
        cells: [
          { kind: "code", source: "int price = 3;" },
          { kind: "code", source: "" },
        ],
      }),
    ),
  });
  await expect(page.locator(".tab.current")).toContainText("cells.ccnb");
  await page.locator(".cm-content").nth(1).click();
  await page.keyboard.type("pri");
  await expect(list(page)).toContainText("printf");
  expect((await rows(page)).slice(0, 2)).toEqual(["price", "—"]);
});
