import { expect, test } from "@playwright/test";
import { strToU8, zipSync } from "fflate";

const program = `#include <stdio.h>
int fib(int n) { return n < 2 ? n : fib(n - 1) + fib(n - 2); }
void unused(void) {}
int main(void) { printf("%d", fib(5)); }
`;

test("a program plays its functions and can be saved as a sound", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto("./");
  await page.locator('input[type="file"]').setInputFiles({
    name: "project.zip",
    mimeType: "application/zip",
    buffer: Buffer.from(
      zipSync({ "fib.c": strToU8(program), "notes.txt": strToU8("") }),
    ),
  });
  await page.getByRole("button", { name: "Open new workspace" }).click();
  await page.locator(".file-row", { hasText: "fib.c" }).click();
  await page.locator('[aria-label="Run options"]').click();
  await page.getByRole("menuitem", { name: "Hear your program" }).click();

  const functions = page.locator(".music-functions button");
  await expect(functions).toHaveText([/fib\s*15/, /main\s*1/], {
    timeout: 60_000,
  });
  await expect(page.getByText("16 calls")).toBeVisible();

  const place = page.getByRole("slider", { name: "Place in the music" });
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(functions.first()).toHaveClass(/sounds/);
  await expect
    .poll(async () => Number(await place.inputValue()))
    .toBeGreaterThan(2);
  await page.getByRole("button", { name: "Pause" }).click();

  await functions.first().click();
  await expect(functions.first()).toHaveAttribute("aria-pressed", "false");

  const saved = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save as sound" }).click();
  expect((await saved).suggestedFilename()).toBe("fib.wav");
});
