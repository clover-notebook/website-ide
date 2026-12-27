import { expect, test } from "@playwright/test";
import { strToU8, zipSync } from "fflate";

const files = {
  "src/list.c": `#include "list.h"

static int count;

int list_add(struct list *list, int value) {
  return ++count;
}
`,
  "include/list.h": `#define LIST_MAX 64
struct list { int values[LIST_MAX]; };
int list_add(struct list *list, int value);
`,
  "shape.cpp": `namespace geo {
struct Circle {
  double area() const { return 3; }
};
}
int main() {}
`,
  "notes.ccnb": JSON.stringify({
    format: "clover-c-notebook",
    version: 1,
    cells: [
      { kind: "code", source: "int first;" },
      { kind: "code", source: "int\ntriple(int x) { return 3 * x; }" },
    ],
  }),
};

test("the search finds functions, types and macros in all files", async ({
  page,
}) => {
  page.on("pageerror", (error) => {
    throw error;
  });
  await page.goto("./");
  await page.locator('input[type="file"]').setInputFiles({
    name: "names.zip",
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
  const query = page.getByPlaceholder("Type a filename, function or command…");
  const results = page.locator(".commands button");
  const position = page.locator("footer .location");

  await page.keyboard.press("Control+k");
  await query.fill("add");
  // Its definition only, not the declaration in the header.
  await expect(results.first()).toHaveText("list_add()src/list.c:5");
  await expect(results.filter({ hasText: "list.h" })).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(page.locator(".tab.current")).toContainText("list.c");
  await expect(position).toContainText("Ln 5");

  await page.keyboard.press("Control+k");
  await query.fill("circle::area");
  await expect(results.first()).toHaveText("geo::Circle::area()shape.cpp:3");
  await query.fill("list_max");
  await expect(results.first()).toHaveText("LIST_MAXinclude/list.h:1");
  await query.fill("triple");
  await expect(results.first()).toHaveText("triple()notes.ccnb");
  await results.first().click();
  await expect(page.locator(".tab.current")).toContainText("notes.ccnb");
  await expect(position).toContainText("Ln 2");
  await page.keyboard.press("Control+k");
  await query.fill("no such thing");
  await expect(page.getByText("No results")).toBeVisible();
});
