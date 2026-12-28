import { createHash } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { openExamples } from "./examples";

const address = "https://account.test";
const part = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

/** The Clover Notebook account, as far as a website sees it. */
class FakeAccount {
  person: { id: string; name: string } | undefined = { id: "p1", name: "ada" };
  // The addresses that were asked for.
  requests: string[] = [];
  #codes = new Map<string, string>();

  async open(page: Page) {
    await page.addInitScript((account) => {
      Object.assign(globalThis, { cloverAccount: { account, tool: "ide" } });
    }, address);
    await this.watch(page);
    await page.route(address + "/auth/oauth2/authorize?**", (route) => {
      const query = new URL(route.request().url()).searchParams;
      const back = new URL(query.get("redirect_uri")!);
      back.searchParams.set("state", query.get("state")!);
      if (this.person) {
        const code = "code" + this.requests.length;
        this.#codes.set(code, query.get("code_challenge")!);
        back.searchParams.set("code", code);
      } else back.searchParams.set("error", "login_required");
      return route.fulfill({
        contentType: "text/html",
        body: `<script>location.replace(${JSON.stringify(back.href)})</script>`,
      });
    });
    await page.route(address + "/auth/oauth2/token", (route) => {
      const body = new URLSearchParams(route.request().postData()!);
      const hash = createHash("sha256").update(body.get("code_verifier")!);
      const code = body.get("code")!;
      const right = this.#codes.get(code) === hash.digest("base64url");
      this.#codes.delete(code);
      const { id, name } = this.person!;
      return route.fulfill({
        status: right ? 200 : 400,
        headers: { "access-control-allow-origin": "*" },
        json: {
          access_token: "key",
          id_token: `x.${part({ sub: id, preferred_username: name })}.x`,
          expires_in: 600,
        },
      });
    });
    page.on("pageerror", (error) => {
      throw error;
    });
  }
  async watch(page: Page) {
    await page.route(address + "/**", (route) => route.fulfill({ body: "" }));
    page.on("request", (request) => {
      if (request.url().startsWith(address)) this.requests.push(request.url());
    });
  }
}
const button = (page: Page) =>
  page.getByRole("button", { name: "Clover Notebook account" });
const signIn = async (page: Page) => {
  await button(page).click();
  await page
    .getByRole("menuitem", { name: "Sign in to Clover Notebook" })
    .click();
  await expect(page.getByRole("status")).toContainText("Signed in as ada");
};

test("nothing of the account shows until it is online", async ({ page }) => {
  const account = new FakeAccount();
  await account.watch(page);
  await page.goto("./");
  await expect(page.locator(".top .run")).toBeVisible();
  await expect(button(page)).toHaveCount(0);
  await page.keyboard.press("Control+K");
  await page.getByRole("textbox").last().fill("Clover Notebook");
  await expect(page.getByText("Clover Notebook website")).toBeVisible();
  await expect(page.getByText("Sign in to Clover Notebook")).toHaveCount(0);
  expect(account.requests).toEqual([]);
});

test("sign in, keep the work, and sign out", async ({ page }) => {
  const account = new FakeAccount();
  await account.open(page);
  await openExamples(page);
  const home = page.url();
  // Nobody is asked about an account they don't have.
  expect(account.requests).toEqual([]);
  await signIn(page);
  expect(page.url()).toBe(home);
  await expect(page.locator(".tab.current")).toContainText("signals.ccnb");

  await button(page).click();
  const menu = page.getByRole("menu");
  await expect(menu).toContainText("ada");
  await expect(
    menu.getByRole("menuitem", { name: "Open Clover Notebook account" }),
  ).toBeVisible();
  await menu
    .getByRole("menuitem", { name: "Sign out of Clover Notebook" })
    .click();
  await expect
    .poll(() => account.requests.at(-1))
    .toBe(address + "/auth/oauth2/revoke");
  await page.reload();
  await button(page).click();
  await expect(
    page.getByRole("menuitem", { name: "Sign in to Clover Notebook" }),
  ).toBeVisible();
});

test("follow a new name, and a sign-out on the account page", async ({
  page,
}) => {
  const account = new FakeAccount();
  await account.open(page);
  await page.goto("./");
  await signIn(page);
  const later = async () => {
    // The key has ended.
    await page.evaluate(() => sessionStorage.clear());
    await page.reload();
  };
  account.person = { id: "p1", name: "grace" };
  await later();
  await expect(button(page)).toHaveAttribute("title", /: grace$/);
  account.person = undefined;
  await later();
  await expect(button(page)).toHaveAttribute(
    "title",
    "Clover Notebook account",
  );
});

test("refuse an answer that this browser did not ask for", async ({ page }) => {
  const account = new FakeAccount();
  await account.open(page);
  await page.goto("./signed-in/?code=theirs&state=theirs");
  await expect(page.getByRole("status")).toContainText("did not finish");
  await expect(button(page)).toHaveAttribute(
    "title",
    "Clover Notebook account",
  );
  expect(account.requests).toEqual([]);
});
