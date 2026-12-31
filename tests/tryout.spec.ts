import { expect, test, type Page } from "@playwright/test";
import { strToU8, zipSync } from "fflate";

const open = async (page: Page, files: Record<string, string>) => {
  await page.goto("/");
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({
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
};
const show = (page: Page, path: string) =>
  page
    .locator(".file-row")
    .filter({ has: page.getByTitle(path, { exact: true }) })
    .click();
const choose = async (page: Page, line: string) => {
  await page
    .locator(".cm-line", { hasText: line })
    .first()
    .click({ button: "right", position: { x: 60, y: 8 } });
  await page.getByRole("menuitem", { name: "Try this function" }).click();
};
/** The panel of the function before stays until this one was read. */
const tryIt = async (page: Page, line: string) => {
  await choose(page, line);
  await expect(
    page
      .getByRole("region", { name: "Try this function" })
      .locator("header b")
      .first(),
  ).toHaveText(line.split(" ").at(-1)!);
};
const answer = (page: Page) => page.getByTestId("answer");
const curve = (page: Page) =>
  page.locator(".try-graph .curve path").last().getAttribute("d");

// A trap and not a wrong address, which ends the headless browser of these tests
// itself. Other browsers survive both.
const program = `#include <stdbool.h>
#include <stdio.h>
#include "point.h"

double half(double x, bool twice) { return twice ? x : x / 2; }
bool is_big(int n) { return n >= 100; }
Point swap(Point p) { return (Point){p.y, p.x}; }
int careful(int n) { if (n > 7) __builtin_trap(); return n; }
int endless(int n) { while (n > 7) printf(""); return n; }
int asks(int n) { int other = 1; scanf("%d", &other); return n + other; }
int main(void) { puts("not this"); }
`;

test("a function answers while its values change", async ({ page }) => {
  await open(page, {
    "main.c": program,
    "point.h": "typedef struct { double x, y; } Point;\n",
  });
  await show(page, "main.c");
  const panel = page.getByRole("region", { name: "Try this function" });

  await tryIt(page, "double half");
  await expect(answer(page)).toHaveText("1.5", { timeout: 60_000 });
  await panel.getByRole("switch", { name: "twice" }).uncheck();
  await expect(answer(page)).toHaveText("0.75");
  await panel.getByLabel("Value of x").fill("5");
  await expect(answer(page)).toHaveText("2.5");

  // The axis goes where the person wants.
  await panel.getByLabel("To").fill("50");
  await panel.getByLabel("From").fill("1");
  await expect(panel.locator("text.below").last()).toHaveText("50");
  await expect(panel.getByLabel("x", { exact: true })).toHaveAttribute(
    "max",
    "50",
  );
  await panel.getByLabel("From").fill("60");
  await expect(panel.getByLabel("From")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(panel.locator("text.below").last()).toHaveText("50");
  await panel.getByLabel("Step").fill("0.001");
  await expect(panel.getByText(/more than 1000 answers/)).toBeVisible();
  await panel.getByRole("button", { name: "Automatic" }).click();
  await expect(panel.getByLabel("From")).toHaveValue("-10");

  // Pointing at the graph chooses a value.
  await panel.getByRole("img").click();
  await expect(panel.getByLabel("Value of x")).not.toHaveValue("5");
  await panel.getByRole("button", { name: "twice" }).click();
  await expect(panel.locator("text.below")).toHaveText(["false", "true"]);

  // A changed function answers anew, and a mistake says where it is.
  await panel.getByLabel("Value of x").fill("4");
  await expect(answer(page)).toHaveText("2");
  await page.locator(".cm-line", { hasText: "double half" }).click();
  await page.keyboard.press("End");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.type("oops ");
  await expect(panel.getByRole("alert")).toContainText("Line 5: ");
  for (let i = 0; i < 5; i++) await page.keyboard.press("Backspace");
  await expect(panel.getByRole("alert")).toHaveCount(0);
  await expect(answer(page)).toHaveText("2");
});

test("true and false, structures and crashes have answers too", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await open(page, {
    "main.c": program,
    "point.h": "typedef struct { double x, y; } Point;\n",
  });
  await show(page, "main.c");
  const panel = page.getByRole("region", { name: "Try this function" });

  await tryIt(page, "bool is_big");
  await expect(answer(page)).toHaveText("false", { timeout: 60_000 });
  // The automatic axis shows where the answer changes.
  await expect(panel.locator(".true").first()).toBeVisible();
  await expect(panel.getByLabel("To")).toHaveValue("150");

  await tryIt(page, "Point swap");
  await panel.getByLabel("Value of p.x").fill("3");
  await expect(answer(page)).toContainText("y = 3");
  const first = await curve(page);
  await panel.getByRole("button", { name: "y = 3" }).click();
  await expect.poll(() => curve(page)).not.toBe(first);

  await tryIt(page, "int careful");
  await expect(answer(page)).toHaveText("5");
  await panel.getByLabel("Value of n").fill("9");
  await expect(answer(page)).toHaveText("It crashed with these values.");
  await panel.getByLabel("Value of n").fill("6");
  await expect(answer(page)).toHaveText("6");

  await tryIt(page, "int endless");
  await expect(answer(page)).toHaveText("5");
  await panel.getByLabel("Value of n").fill("9");
  await expect(answer(page)).toHaveText("It didn't end after 3 seconds.");
  await panel.getByLabel("Value of n").fill("6");
  await expect(answer(page)).toHaveText("6");

  // Nobody is there to type what a function asks for.
  await tryIt(page, "int asks");
  await expect(answer(page)).toHaveText("6");
  for (const [value, sum] of [
    ["7", "8"],
    ["8", "9"],
  ]) {
    await panel.getByLabel("Value of n").fill(value);
    await expect(answer(page)).toHaveText(sum);
  }

  // The outline offers it too.
  await page
    .getByRole("button", { name: "is_big()" })
    .click({ button: "right" });
  await page.getByRole("menuitem", { name: "Try this function" }).click();
  await expect(answer(page)).toHaveText("false");

  await choose(page, "int main");
  await expect(page.getByText(/whole program/)).toBeVisible();
  await page.keyboard.press("Escape");
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(panel).toHaveCount(0);
});

test("a header of C++ works, with the types of its library", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await open(page, {
    "main.cpp": '#include "shop.hpp"\nint main() {}\n',
    "shop.hpp": `#pragma once
#include <stdexcept>
#include <string>
#include <vector>
namespace shop {
struct Item { std::string name; double price; };
inline Item add(Item item, const std::vector<double> &more) { for (double one : more) item.price += one; return item; }
inline int checked(int n) { if (n < 0) throw std::invalid_argument("too small"); return n; }
}
`,
  });
  await show(page, "shop.hpp");
  await tryIt(page, "inline Item add");
  await expect(answer(page)).toContainText('name = "hello"', {
    timeout: 90_000,
  });
  await expect(answer(page)).toContainText("price = 29.5");
  await tryIt(page, "inline int checked");
  await expect(answer(page)).toHaveText("5", { timeout: 60_000 });
  await page.getByLabel("Value of n").fill("-1");
  await expect(answer(page)).toHaveText("It threw an exception: too small");
});

test("works in a browser without JSPI", async ({ page }) => {
  test.setTimeout(120_000);
  // As in the test of input in workbench.spec.ts.
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    const cache = await caches.open(
      (await caches.keys()).find((name) => name.startsWith("clover-shell-"))!,
    );
    const worker = (await cache.keys()).find(({ url }) =>
      url.includes("/run.worker-"),
    )!;
    const source = await (await cache.match(worker))!.text();
    await cache.put(
      worker,
      new Response("WebAssembly.Suspending=undefined;\n" + source, {
        headers: { "Content-Type": "text/javascript" },
      }),
    );
  });
  await open(page, {
    "main.c": program,
    "point.h": "typedef struct { double x, y; } Point;\n",
  });
  await show(page, "main.c");
  await tryIt(page, "bool is_big");
  await expect(answer(page)).toHaveText("false", { timeout: 60_000 });
  for (const [value, text] of [
    ["100", "true"],
    ["99", "false"],
  ]) {
    await page.getByLabel("Value of n").fill(value);
    await expect(answer(page)).toHaveText(text);
  }
  await expect(page.locator(".try-graph .true").first()).toBeVisible();
});
