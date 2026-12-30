import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import { openExamples } from "./examples";
import { startRelay } from "./relay";

let relay: Awaited<ReturnType<typeof startRelay>>;
const people: BrowserContext[] = [];
test.beforeAll(async ({ baseURL }) => {
  relay = await startRelay(new URL(baseURL!).origin);
});
test.afterAll(() => relay.stop());
test.afterEach(async () => {
  for (const person of people.splice(0)) await person.close();
});

/** A browser of its own, as on another computer. */
async function newPerson(browser: Browser, options = {}) {
  const context = await browser.newContext({
    permissions: ["clipboard-read", "clipboard-write"],
    ...options,
  });
  people.push(context);
  const page = await context.newPage();
  await page.addInitScript((address) => {
    Object.assign(globalThis, { cloverRelay: address });
  }, relay.address);
  page.on("pageerror", (error) => {
    throw error;
  });
  return page;
}
const editor = (page: Page) => page.locator(".editor.full .cm-content");
const openFile = async (page: Page, name: string) => {
  await page.locator(".file-name", { hasText: name }).click();
  await expect(page.locator(".tab.current")).toContainText(name);
};
const dialog = (page: Page) => page.getByRole("dialog");

async function share(host: Page, name = "Ada") {
  await host.getByRole("button", { name: "Code together" }).click();
  await host.getByLabel("Your name, for the others").fill(name);
  await host.getByRole("button", { name: "Start and get the link" }).click();
  await expect(dialog(host).getByText("Connecting…")).toHaveCount(0);
  await host.getByRole("button", { name: "Copy link" }).click();
  const link = await host.evaluate(() => navigator.clipboard.readText());
  await dialog(host).getByRole("button", { name: "Close" }).click();
  return link;
}
async function ask(guest: Page, link: string, name: string) {
  await guest.goto(link);
  await guest.getByLabel("Your name, for the others").fill(name);
  await guest.getByRole("button", { name: "Ask to join" }).click();
}
async function join(
  host: Page,
  guest: Page,
  link: string,
  name = "Bo",
  how = "Let in to edit",
) {
  await ask(guest, link, name);
  const bar = host.getByRole("group", { name: "Wants to join" });
  await expect(bar).toContainText(name);
  const code = await dialog(guest).locator("strong").textContent();
  expect(code).toMatch(/^\d{4}$/);
  await expect(bar).toContainText(code!);
  await bar.getByRole("button", { name: how }).click();
  await expect(guest.getByRole("group", { name: "Visit" })).toContainText(
    "You are in the workspace of Ada",
  );
}

test("nothing of it shows without a relay", async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(globalThis, { cloverRelay: "" });
  });
  await page.goto("./");
  await expect(page.locator(".top .run")).toBeVisible();
  // The update that announced it is on the start page and stays.
  const button = page.getByRole("button", {
    name: "Code together",
    exact: true,
  });
  await expect(button).toHaveCount(0);
  await page.getByRole("button", { name: "File", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: /Sync/ })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: /together/ })).toHaveCount(0);
});

test("two people write in one program and see each other", async ({
  browser,
}) => {
  const host = await newPerson(browser);
  const guest = await newPerson(browser);
  await openExamples(host);
  await openFile(host, "main.c");
  const link = await share(host);
  expect(link).toContain("#together=");
  await join(host, guest, link);
  // The secret is not left in the address.
  expect(guest.url()).not.toContain("together");
  // The guest starts where the host is.
  await expect(guest.locator(".tab.current")).toContainText("main.c");
  const start = await editor(host).innerText();
  await expect.poll(() => editor(guest).innerText()).toBe(start);

  // Both type at the same time, at different places.
  await editor(host).click();
  await host.keyboard.press("Control+Home");
  await editor(guest).click();
  await guest.keyboard.press("Control+End");
  await Promise.all([
    host.keyboard.type("// from the host\n", { delay: 15 }),
    guest.keyboard.type("\n// from the guest", { delay: 15 }),
  ]);
  for (const page of [host, guest]) {
    await expect(editor(page)).toContainText("// from the host");
    await expect(editor(page)).toContainText("// from the guest");
  }
  await expect
    .poll(() => editor(guest).innerText())
    .toBe(await editor(host).innerText());
  await expect(host.locator(".other-caret b")).toHaveAttribute(
    "data-name",
    "Bo",
  );
  await expect(guest.locator(".other-caret b")).toHaveAttribute(
    "data-name",
    "Ada",
  );

  // Undo takes back only one's own words.
  await editor(guest).press("Control+z");
  await expect(editor(host)).not.toContainText("// from the guest");
  await expect(editor(host)).toContainText("// from the host");

  // A new file, and going to where someone is.
  await openFile(guest, "signals.ccnb");
  await host.getByRole("button", { name: /Coding together/ }).click();
  await dialog(host).getByRole("button", { name: "Go to where Bo is" }).click();
  await expect(host.locator(".tab.current")).toContainText("signals.ccnb");

  // Ends for both.
  await host.getByRole("button", { name: /Coding together/ }).click();
  await host.getByRole("button", { name: "Stop for everyone" }).click();
  await expect(guest.getByRole("group", { name: "Visit" })).toContainText(
    "stopped sharing",
  );
  await expect(host.locator(".other-caret")).toHaveCount(0);
});

test("a visit leaves the guest's own work alone", async ({ browser }) => {
  const host = await newPerson(browser);
  const guest = await newPerson(browser);
  await openExamples(host);
  await openFile(host, "main.c");
  await openExamples(guest);
  await openFile(guest, "main.c");
  await editor(guest).click();
  await guest.keyboard.press("Control+Home");
  await guest.keyboard.type("// my own\n");
  await expect(guest.locator(".saved")).toContainText("Saved");
  const link = await share(host);
  await join(host, guest, link);
  await expect(editor(guest)).not.toContainText("my own");
  await expect(editor(host)).not.toContainText("my own");
  await editor(guest).click();
  await guest.keyboard.press("Control+Home");
  await guest.keyboard.type("// for both\n");
  await expect(editor(host)).toContainText("// for both");
  // Even if the page is closed without a word.
  const other = await guest.context().newPage();
  await other.goto("./");
  await expect(editor(other)).toContainText("// my own");
  await other.close();

  await guest
    .getByRole("group", { name: "Visit" })
    .getByRole("button", { name: "Leave" })
    .click();
  await guest.getByRole("button", { name: "Keep a copy" }).click();
  await expect(editor(guest)).toContainText("// for both");
  await expect(guest.locator(".saved")).toContainText("Saved");
  await guest.reload();
  await expect(editor(guest)).toContainText("// for both");
  await guest.getByRole("button", { name: "Switch workspace" }).click();
  await dialog(guest)
    .getByRole("button", { name: /^My workspace|^Examples|^CLOVER|files/i })
    .first()
    .click();
  await expect(editor(guest)).toContainText("// my own");
});

test("someone who only looks can't change anything", async ({ browser }) => {
  const host = await newPerson(browser);
  const guest = await newPerson(browser);
  await openExamples(host);
  await openFile(host, "main.c");
  await join(host, guest, await share(host), "Vi", "Let in to look");
  await expect(guest.getByRole("group", { name: "Visit" })).toContainText(
    "can only look",
  );
  const before = await editor(host).innerText();
  await editor(guest).click();
  await guest.keyboard.type("nothing");
  await guest.locator(".file-name", { hasText: "main.c" }).click();
  await guest.keyboard.press("Delete");
  const confirm = dialog(guest).getByRole("button", { name: /Delete/ });
  if (await confirm.count()) await confirm.click();
  await expect(guest.locator(".file-name", { hasText: "main.c" })).toHaveCount(
    1,
  );
  expect(await editor(guest).innerText()).toBe(before);
  // From now on it works, without joining again.
  await host.getByRole("button", { name: /Coding together/ }).click();
  await host.getByLabel("What Vi can do").selectOption("Can edit");
  await dialog(host).getByRole("button", { name: "Close" }).click();
  await expect(guest.getByRole("group", { name: "Visit" })).not.toContainText(
    "only look",
  );
  await editor(guest).click();
  await guest.keyboard.press("Control+Home");
  await guest.keyboard.type("// now\n");
  await expect(editor(host)).toContainText("// now");

  await host.getByRole("button", { name: /Coding together/ }).click();
  await dialog(host).getByRole("button", { name: "Remove Vi" }).click();
  await expect(guest.getByRole("group", { name: "Visit" })).toContainText(
    "ended your visit",
  );
});

test("cells of a notebook are shared, and outputs are not", async ({
  browser,
}) => {
  const host = await newPerson(browser);
  const guest = await newPerson(browser);
  await openExamples(host);
  await join(host, guest, await share(host));
  const cells = (page: Page) => page.locator("[data-cell]");
  const count = await cells(host).count();
  await expect(cells(guest)).toHaveCount(count);
  await guest.getByTitle("Add a C code cell").first().click();
  await expect(cells(host)).toHaveCount(count + 1);
  await guest.keyboard.type('printf("from the guest\\n");');
  await expect(host.locator(".notebook-scroll")).toContainText(
    "from the guest",
  );
  // Someone else's code asks before it runs.
  await guest.keyboard.press("Control+Enter");
  await expect(dialog(guest)).toContainText("Ada shares it with you");
  await dialog(guest).getByRole("button", { name: "Trust and run" }).click();
  await expect(guest.locator(".output").last()).toBeVisible({
    timeout: 45000,
  });
  // The example comes with some of its own.
  await expect(
    guest.locator(".output", { hasText: "from the guest" }),
  ).toBeVisible();
  await expect(
    host.locator(".output", { hasText: "from the guest" }),
  ).toHaveCount(0);
});

test("a refused or old link says what happened", async ({ browser }) => {
  const host = await newPerson(browser);
  const guest = await newPerson(browser);
  await openExamples(host);
  const link = await share(host);
  await ask(guest, link, "Bo");
  await host
    .getByRole("group", { name: "Wants to join" })
    .getByRole("button", { name: "Refuse" })
    .click();
  await expect(dialog(guest).getByRole("alert")).toContainText(
    "did not let you in",
  );
  await dialog(guest).getByRole("button", { name: "Cancel" }).click();
  await host.getByRole("button", { name: /Coding together/ }).click();
  await host.getByRole("button", { name: "Stop for everyone" }).click();
  await guest.goto("about:blank");
  await ask(guest, link, "Bo");
  await expect(dialog(guest).getByRole("alert")).toContainText(
    "Nobody is sharing",
  );
  await guest.goto("about:blank");
  await guest.goto(link.slice(0, -3));
  await expect(guest.getByText("This link is incomplete")).toBeVisible();
});
