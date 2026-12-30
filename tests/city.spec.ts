import { expect, test } from "@playwright/test";
import { strToU8, zipSync } from "fflate";

test("the city leads to a file and to one of its functions", async ({
  page,
}) => {
  await page.goto("./");
  await page.locator('input[type="file"]').setInputFiles({
    name: "project.zip",
    mimeType: "application/zip",
    buffer: Buffer.from(
      zipSync({
        "main.c": strToU8("int main(void) { return 0; }\n"),
        "src/list.c": strToU8(
          "int push(void) { return 1; }\n\nint pop(void) { return 2; }\n",
        ),
      }),
    ),
  });
  await page.getByRole("button", { name: "Open new workspace" }).click();
  await page.getByRole("button", { name: "View", exact: true }).click();
  await page.getByRole("menuitem", { name: "Your project at night" }).click();

  const city = page.getByRole("application");
  const status = page.locator(".city-bar [role=status]");
  await expect(status).toContainText("main.c");
  await city.press("End");
  await expect(status).toContainText("list.c");
  await expect(status).toContainText("2 lit windows");
  await city.press("ArrowDown");
  await city.press("ArrowDown");
  await expect(status).toContainText("pop");
  await page.getByRole("button", { name: "Go to this function" }).click();
  await expect(city).toBeHidden();
  await expect(page.locator(".cm-activeLine")).toContainText("int pop");

  // Opens where the user is, and a click in the picture chooses another house.
  await page.getByRole("button", { name: "View", exact: true }).click();
  await page.getByRole("menuitem", { name: "Your project at night" }).click();
  await expect(status).toContainText("list.c");
  await city.press("Home");
  await expect(status).toContainText("main.c");
  await city.press("Enter");
  await expect(page.locator(".cm-content")).toContainText("int main");
});
