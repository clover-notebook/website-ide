import { expect, test, type Page } from "@playwright/test";
import { strToU8, zipSync } from "fflate";

const files = {
  "main.c": "int sum;\nint sums;\nint main(void) { return sum; }\n",
  "src/other.c": "extern int sum;\nint Sum(void) { return sum + 1; }\n",
  "notes.md": "The sum is here.\n",
};

async function openFiles(page: Page) {
  page.on("pageerror", (error) => {
    throw error;
  });
  await page.goto("./");
  await page.locator('input[type="file"]').setInputFiles({
    name: "sums.zip",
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
  await page.keyboard.press("Control+Shift+f");
}

test("search has match case, whole words and patterns", async ({ page }) => {
  await openFiles(page);
  const search = page.getByLabel("Search all files");
  const matches = page.locator(".search-match");
  await search.fill("sum");
  await expect(matches).toHaveCount(7);
  await expect(page.getByText("7 matches")).toBeVisible();
  await page.getByRole("button", { name: "Whole word" }).click();
  await expect(matches).toHaveCount(6);
  await page.getByRole("button", { name: "Match case" }).click();
  await expect(matches).toHaveCount(5);
  await page.getByRole("button", { name: "Pattern" }).click();
  await search.fill("sum(");
  await expect(page.getByRole("alert")).toContainText(
    "This pattern can’t be read",
  );
  await search.fill("int \\w+;");
  await expect(matches).toHaveCount(3);
  await matches.nth(1).getByRole("button").first().click();
  await expect(page.locator(".tab.current")).toContainText("main.c");
  await expect(page.locator("footer .location")).toContainText("Ln 2");
  // A file folds away.
  await page.locator(".search-file button").first().click();
  await expect(matches).toHaveCount(1);
});

test("replaces one, a file or everything, and takes it back", async ({
  page,
}) => {
  await openFiles(page);
  await page.getByLabel("Search all files").fill("sum");
  await page.getByRole("button", { name: "Match case" }).click();
  await page.getByRole("button", { name: "Whole word" }).click();
  await page.getByRole("button", { name: "Show replace" }).click();
  await page.getByLabel("Replace with").fill("total");
  const matches = page.locator(".search-match");
  await expect(matches.first()).toHaveText("1int sumtotal;");
  await expect(matches).toHaveCount(5);

  await matches.first().hover();
  await matches
    .first()
    .getByRole("button", { name: "Replace this one" })
    .click();
  await expect(matches).toHaveCount(4);
  const code = page.locator(".cm-content");
  await expect(code).toContainText("int total;int sums;");
  await page
    .getByRole("button", { name: "Replace all in src/other.c" })
    .click();
  await expect(matches).toHaveCount(2);
  await page.getByRole("button", { name: "Replace all in all files" }).click();
  await expect(matches).toHaveCount(0);
  await expect(page.getByText("Replaced 2 matches in 2 files")).toBeVisible();
  await expect(code).toContainText("return total;");

  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(matches).toHaveCount(2);
  await expect(code).toContainText("int total;int sums;");
  await expect(code).toContainText("return sum;");
});
