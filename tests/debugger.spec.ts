import { expect, test, type Page } from "@playwright/test";
import { strToU8, zipSync } from "fflate";
import { openExamples } from "./examples";

test.describe.configure({ timeout: 120_000 });
const slow = { timeout: 60_000 };

async function openProject(
  page: Page,
  files: Record<string, string>,
  first: string,
) {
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
  await page
    .locator(".file-row")
    .filter({ has: page.getByTitle(first, { exact: true }) })
    .click();
  await expect(page.locator(".tab.current")).toContainText(first);
}
/** Clicks beside the number of a line. */
async function mark(page: Page, line: number, button?: "right") {
  const number = page
    .locator(".cm-lineNumbers .cm-gutterElement")
    .filter({ hasText: RegExp(`^${line}$`) });
  const row = (await number.boundingBox())!;
  const gutter = (await page.locator(".cm-stops").boundingBox())!;
  await page.mouse.click(gutter.x + gutter.width / 2, row.y + row.height / 2, {
    button,
  });
}
const bar = (page: Page) => page.getByRole("group", { name: "Debugger" });
const panel = (page: Page) => page.locator(".debugger");
const place = (page: Page) => bar(page).getByRole("status");
const value = (page: Page, name: string) =>
  panel(page)
    .locator(".debug-row")
    .filter({ has: page.locator("code").getByText(name, { exact: true }) })
    .locator(".value");
const lit = (page: Page) => page.locator(".cm-playback");

test.beforeEach(async ({ page }) => {
  page.on("pageerror", (error) => {
    throw error;
  });
  await page.goto("./");
});

const list = {
  "main.c": `#include "list.h"
#include <stdio.h>
int main(void) {
  struct node nodes[3];
  struct node *list = NULL;
  for (int i = 0; i < 3; i++)
    list = push(list, &nodes[i], i * 10);
  printf("%d\\n", sum(list));
}
`,
  "list.h": `struct node {
  int value;
  struct node *next;
};
struct node *push(struct node *list, struct node *node, int value);
int sum(const struct node *list);
`,
  "list.c": `#include "list.h"
#include <stddef.h>
struct node *push(struct node *list, struct node *node, int value) {
  node->value = value;
  node->next = list;
  return node;
}
int sum(const struct node *list) {
  int total = 0;
  for (; list != NULL; list = list->next)
    total += list->value;
  return total;
}
`,
};

test("stops at a breakpoint, steps into another file and shows values", async ({
  page,
}) => {
  await openProject(page, list, "main.c");
  await mark(page, 8);
  await expect(page.locator(".toast")).toContainText("the bug beside Run");
  await page.locator(".top").getByRole("button", { name: "Debug" }).click();
  await expect(place(page)).toContainText("Stopped at a breakpoint", slow);
  await expect(place(page)).toContainText("main.c:8");
  await expect(lit(page)).toContainText("sum(list)");

  // Inside the list, one node after the other.
  await panel(page)
    .getByRole("button", { name: /^list 0x/ })
    .click();
  await expect(value(page, "value")).toHaveText("20");
  await panel(page)
    .getByRole("button", { name: /^next 0x/ })
    .click();
  await expect(value(page, "value")).toHaveText(["20", "10"]);

  await page.keyboard.press("F7");
  await expect(place(page)).toContainText("list.c:9");
  await expect(page.locator(".tab.current")).toContainText("list.c");
  await panel(page).getByLabel("Watch expression").fill("total + list->value");
  await page.keyboard.press("Enter");
  await page.keyboard.press("F10");
  await page.keyboard.press("F10");
  await expect(place(page)).toContainText("list.c:11");
  await expect(value(page, "total + list->value")).toHaveText("20");
  await page.keyboard.press("F10");
  await expect(value(page, "total")).toHaveText("20");
  await expect(value(page, "total")).toHaveClass(/changed/);

  // The function that called this one has variables of its own.
  await panel(page)
    .getByRole("button", { name: /^main main/ })
    .click();
  await expect(page.locator(".tab.current")).toContainText("main.c");
  await expect(value(page, "nodes")).toBeVisible();

  await page.keyboard.press("F8");
  await expect(page.locator(".console")).toContainText("30");
  await expect(page.locator(".console")).toContainText("exited with code 0");
  await expect(bar(page)).toBeHidden();
  await expect(lit(page)).toHaveCount(0);
});

test("a program can be debugged right after a run, and the other way round", async ({
  page,
}) => {
  await openProject(page, list, "main.c");
  await mark(page, 8);
  await page.keyboard.press("F8");
  await expect(page.locator(".console")).toContainText("code 0", slow);
  await page.locator(".top").getByRole("button", { name: "Debug" }).click();
  await expect(place(page)).toContainText("main.c:8", slow);
  await page.keyboard.press("F8");
  await expect(bar(page)).toBeHidden();

  await page.keyboard.press("F8");
  await expect(page.locator(".console")).toContainText("Run main.c", slow);
  await expect(page.locator(".console")).toContainText("code 0", slow);
});

test("breakpoints have conditions, follow their line and stay after a reload", async ({
  page,
}) => {
  await openProject(page, list, "main.c");
  await mark(page, 7, "right");
  await page.getByRole("menuitem", { name: "Stop only if…" }).click();
  await page.getByLabel("Stop only if").fill("i == 2");
  await page.keyboard.press("Enter");
  await expect(panel(page)).toContainText("Only if i == 2");

  // A new line above moves it.
  await page.locator(".cm-line").first().click();
  await page.keyboard.press("Home");
  await page.keyboard.press("Enter");
  await expect(panel(page)).toContainText("main.c:8");
  await expect(page.getByText("Saved locally")).toBeVisible();
  await page.reload();
  await expect(page.locator(".cm-stop.conditional")).toBeVisible();

  await page.keyboard.press("Control+F8");
  await expect(place(page)).toContainText("main.c:8", slow);
  await expect(value(page, "i")).toHaveText("2");
  await page.keyboard.press("Shift+F8");
  await expect(bar(page)).toBeHidden();
  await page.locator(".cm-playback, .cm-line").nth(7).click();
  await page.keyboard.press("F9");
  await expect(page.locator(".cm-stop:not(.hidden)")).toHaveCount(0);
});

test("a program that never ends can be paused, and stops at a new breakpoint", async ({
  page,
}) => {
  await openProject(
    page,
    {
      "main.c": `int main(void) {
  unsigned n = 0;
  for (;;) {
    n++;
  }
}
`,
    },
    "main.c",
  );
  await page.keyboard.press("Control+F8");
  await expect(place(page)).toContainText("Stopped at the first line", slow);
  await page.keyboard.press("F8");
  await expect(place(page)).toContainText("Running in the debugger");
  await bar(page).getByRole("button", { name: "Pause" }).click();
  await expect(place(page)).toContainText(/main\.c:[345]/);
  await page.keyboard.press("F8");
  await expect(place(page)).toContainText("Running in the debugger");
  await mark(page, 4);
  await expect(place(page)).toContainText("Stopped at a breakpointmain.c:4");
  await bar(page).getByRole("button", { name: /^Stop/ }).click();
  await expect(bar(page)).toBeHidden();
});

test("shows C++ containers, objects and what each thread does", async ({
  page,
}) => {
  await openProject(
    page,
    {
      "main.cpp": `#include <iostream>
#include <map>
#include <memory>
#include <string>
#include <thread>
#include <vector>
struct Shape {
  virtual ~Shape() = default;
  virtual double area() const = 0;
};
struct Circle : Shape {
  double radius = 2;
  double area() const override { return 3 * radius * radius; }
};
int main() {
  std::vector<std::string> names{"ada", "bob"};
  std::map<std::string, int> ages{{"ada", 36}, {"bob", 41}};
  std::unique_ptr<Shape> shape = std::make_unique<Circle>();
  int shared = 0;
  std::thread worker([&] {
    for (int i = 0; i < 3; i++) {
      shared += i;
      std::this_thread::yield();
    }
  });
  worker.join();
  std::cout << names.size() << shared << shape->area() << "\\n";
}
`,
    },
    "main.cpp",
  );
  await mark(page, 22);
  await page.keyboard.press("Control+F8");
  await expect(place(page)).toContainText("main.cpp:22", slow);
  await expect(panel(page)).toContainText("Main thread");
  await expect(panel(page)).toContainText("Thread 1");
  await mark(page, 22);
  await panel(page)
    .getByRole("button", { name: /^main main/ })
    .click();
  await expect(value(page, "names")).toHaveText('{"ada", "bob"}');
  await expect(value(page, "ages")).toHaveText('{["ada"] = 36, ["bob"] = 41}');
  await panel(page)
    .getByRole("button", { name: /^shape / })
    .click();
  await panel(page).getByRole("button", { name: /^\* / }).click();
  await expect(panel(page)).toContainText("radius");
  await page.keyboard.press("F8");
  await expect(page.locator(".console")).toContainText("2312");
});

test("works in a browser without JSPI", async ({ page }) => {
  // As in the test of input in workbench.spec.ts.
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
  await openProject(page, list, "main.c");
  await mark(page, 8);
  await page.keyboard.press("Control+F8");
  await expect(place(page)).toContainText("main.c:8", slow);
  await page.keyboard.press("F7");
  await expect(place(page)).toContainText("list.c:9");
  await panel(page)
    .getByRole("button", { name: /^list 0x/ })
    .click();
  await expect(value(page, "value")).toHaveText("20");
  await page.keyboard.press("F8");
  await expect(page.locator(".console")).toContainText("exited with code 0");
});

test("a notebook has no debugger yet", async ({ page }) => {
  await openExamples(page);
  await expect(page.locator(".cm-stops")).toHaveCount(0);
  await expect(
    page.locator(".top").getByRole("button", { name: "Debug" }),
  ).toHaveCount(0);
});
