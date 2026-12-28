import { expect, test, type Page } from "@playwright/test";
import type { FromHost, ToHost } from "../src/host/protocol";

// Stands in for VS Code or CLion: a page that has Clover Notebook in a frame.
const editor = `<!doctype html><style>
html, body, iframe { margin: 0; border: 0; width: 100%; height: 100% }
</style><iframe src="./?host=test"></iframe><script>
window.received = [];
const frame = document.querySelector("iframe");
window.send = (clover) => frame.contentWindow.postMessage({ clover }, "*");
addEventListener("message", ({ data }) => received.push(data.clover));
</script>`;
const base64 = (text: string) => btoa(text);
const notebook = (...sources: string[]) =>
  JSON.stringify({
    format: "clover-c-notebook",
    version: 1,
    cells: sources.map((source) => ({ kind: "code", source })),
  });

async function open(
  page: Page,
  text: string,
  more: Partial<FromHost & { type: "open" }> = {},
) {
  await page.route("**/editor.html", (route) =>
    route.fulfill({ contentType: "text/html", body: editor }),
  );
  await page.goto("./editor.html");
  await expect.poll(() => types(page)).toContain("ready");
  await send(page, {
    type: "open",
    path: "src/demo.ccnb",
    text,
    files: [
      {
        path: "src/shapes.h",
        base64: base64("static int area(int w, int h) { return w * h; }\n"),
      },
    ],
    scheme: "light",
    ...more,
  });
  const frame = page.frameLocator("iframe");
  await expect(frame.locator(".cell").first()).toBeVisible();
  return frame;
}
const send = (page: Page, message: FromHost) =>
  page.evaluate((message) => (window as any).send(message), message);
const received = (page: Page): Promise<ToHost[]> =>
  page.evaluate(() => (window as any).received);
const types = async (page: Page) =>
  (await received(page)).map(({ type }) => type);
const latest = async <T extends ToHost["type"]>(page: Page, type: T) =>
  (await received(page)).findLast(
    (message): message is ToHost & { type: T } => message.type === type,
  );

test("a notebook runs inside another editor with the files of its project", async ({
  page,
}) => {
  const frame = await open(
    page,
    notebook(
      '#include "shapes.h"\nprintf("area %d\\n", area(6, 7));\nFILE *f = fopen("out.txt", "w");\nfputs("made", f);\nfclose(f);',
    ),
  );
  // What the editor around it does is not here.
  await expect(frame.locator(".tabline")).toBeHidden();
  await expect(
    frame.getByRole("button", { name: "Explorer", exact: true }),
  ).toHaveCount(0);
  await expect(frame.locator("html")).toHaveAttribute("data-scheme", "light");
  // Opening it changed nothing.
  await page.waitForTimeout(500);
  expect(await types(page)).toEqual(["ready"]);

  await send(page, { type: "run-all" });
  await expect(frame.getByRole("region", { name: /output/ })).toContainText(
    "area 42",
    { timeout: 60_000 },
  );
  await expect
    .poll(async () => (await latest(page, "edit"))?.text)
    .toContain("area 42");

  await frame.locator("footer .term-trigger").click();
  await frame
    .getByRole("button", { name: /^Files/ })
    .last()
    .click();
  await frame.getByRole("button", { name: /^Keep .*out.txt/ }).click();
  await expect
    .poll(() => latest(page, "write"))
    .toMatchObject({ base64: base64("made"), created: true });
});

test("typing, saving and changes from outside stay in step", async ({
  page,
}) => {
  const frame = await open(page, notebook("int a;", "int b;"));
  const code = frame.locator(".cm-content");
  await code.last().click();
  await page.keyboard.press("End");
  await page.keyboard.type(" // typed");
  await page.keyboard.press("Control+s");
  await expect.poll(() => types(page)).toContain("save");
  // VS Code does not save a file that it believes has no changes.
  expect((await types(page)).slice(-2)).toEqual(["edit", "save"]);
  expect((await latest(page, "edit"))!.text).toContain("int b; // typed");
  await code.last().click();
  await page.keyboard.press("End");
  await page.keyboard.type("!");
  await send(page, { type: "flush", id: 7 });
  await expect.poll(() => latest(page, "flushed")).toMatchObject({ id: 7 });
  const { text } = (await latest(page, "edit"))!;
  const flushed = await latest(page, "flushed");
  expect(flushed!.text ?? text).toContain("int b; // typed!");

  const before = (await received(page)).filter(({ type }) => type === "edit");
  await send(page, { type: "text", text: notebook("int c;", "int a;") });
  await expect(code).toHaveText(["int c;", "int a;"]);
  await page.waitForTimeout(500);
  // It does not come back as an edit.
  expect(
    (await received(page)).filter(({ type }) => type === "edit").length,
  ).toBe(before.length);
});

test("shortcuts, links and settings go to the editor around it", async ({
  page,
}) => {
  const frame = await open(page, notebook("int a;"));
  await frame.locator(".cm-content").first().click();
  await page.keyboard.press("Control+p");
  await expect
    .poll(() => latest(page, "key"))
    .toMatchObject({ key: "p", ctrlKey: true, shiftKey: false });
  await page.keyboard.press("Control+Shift+f");
  await expect
    .poll(() => latest(page, "key"))
    .toMatchObject({ code: "KeyF", ctrlKey: true, shiftKey: true });
  const keys = (await types(page)).filter((type) => type === "key").length;
  // Clover uses this one itself, and letters belong to the code.
  await page.keyboard.press("Control+/");
  await page.keyboard.press("x");
  await page.waitForTimeout(200);
  expect((await types(page)).filter((type) => type === "key").length).toBe(
    keys,
  );

  await send(page, { type: "scheme", scheme: "dark" });
  await expect(frame.locator("html")).toHaveAttribute("data-scheme", "dark");
  await frame.getByRole("button", { name: "Help" }).click();
  await frame.getByRole("menuitem", { name: /website/ }).click();
  await expect
    .poll(() => latest(page, "browse"))
    .toMatchObject({ url: "https://clover-notebook.net/" });
  await frame.getByRole("button", { name: "Toggle theme" }).click();
  await expect
    .poll(() => latest(page, "settings"))
    .toMatchObject({ settings: { theme: "light", themeFromSystem: false } });
});

test("Vim's :w and :q save and close in the editor around it", async ({
  page,
}) => {
  const frame = await open(page, notebook("int a;"), {
    settings: { vim: true },
  });
  await expect(frame.locator(".vim-keys").first()).toBeVisible();
  await frame.locator(".cm-content").first().click();
  await page.keyboard.type("0ix\n");
  await page.keyboard.press("Escape");
  await page.keyboard.type(":w\n");
  await expect.poll(() => types(page)).toContain("save");
  await page.keyboard.type("x:q\n");
  await expect.poll(() => types(page)).toContain("close");
  const all = await received(page);
  expect(all.at(-1)).toEqual({ type: "close" });
  expect(JSON.stringify(all.at(-2))).toContain("nt a;");
  // Its keys stay in the page.
  expect(all.filter(({ type }) => type === "key")).toEqual([]);
  await expect(frame.locator(".cm-content").first()).toBeVisible();
});

test("C++ renames the notebook, and other files open in the editor", async ({
  page,
}) => {
  const frame = await open(
    page,
    notebook('#include "shapes.h"\nint n = area(1, 2);'),
  );
  await frame.locator(".cm-content").getByText("area").click();
  await page.keyboard.press("F12");
  await expect
    .poll(() => latest(page, "show"))
    .toMatchObject({ path: "src/shapes.h", line: 1 });
  await expect(frame.locator(".cell")).toHaveCount(1);
  await frame.getByRole("button", { name: "C++", exact: true }).click();
  await expect
    .poll(() => latest(page, "rename"))
    .toEqual({ type: "rename", path: "src/demo.ccnb", to: "src/demo.cppcnb" });
});

test("code from a project that is not trusted asks before it runs", async ({
  page,
}) => {
  const frame = await open(page, notebook('puts("ran");'), { untrusted: true });
  await page.keyboard.press("Escape");
  await send(page, { type: "run-all" });
  await expect(frame.getByRole("dialog")).toBeVisible();
  await expect(frame.getByRole("region", { name: /output/ })).toHaveCount(0);
});
