import { expect, test } from "@playwright/test";
import { strToU8, zipSync } from "fflate";

const program = (rounds: number) => `#include <stdio.h>
int main(void) {
    volatile unsigned sum = 0;
    for (unsigned i = 0; i < ${rounds}u; i++) sum += i;
    puts("done");
}
`;

test("programs race against each other, and one that can't be built stays behind", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto("./");
  await page.locator('input[type="file"]').setInputFiles({
    name: "project.zip",
    mimeType: "application/zip",
    buffer: Buffer.from(
      zipSync({
        "slow.c": strToU8(program(60_000_000)),
        "broken.c": strToU8("int main(void) { return x; }\n"),
        "quick.c": strToU8(program(3_000_000)),
      }),
    ),
  });
  await page.getByRole("button", { name: "Open new workspace" }).click();
  await page.locator(".file-row", { hasText: "slow.c" }).click();
  await page.locator('[aria-label="Run options"]').click();
  await page.getByRole("menuitem", { name: "Race", exact: true }).click();

  const programs = page.getByRole("combobox", { name: "Program" });
  await expect(programs).toHaveCount(3);
  await programs.nth(1).selectOption("quick.c");
  await programs.nth(2).selectOption("broken.c");
  await page.getByRole("button", { name: "Start the race" }).click();
  await expect(programs.first()).toBeDisabled();
  await expect(page.getByRole("button", { name: "Race again" })).toBeEnabled({
    timeout: 90_000,
  });

  const times = page.getByTestId("time");
  await expect(times.nth(0)).toHaveText(/^[\d.]+ m?s$/);
  await expect(times.nth(1)).toHaveText(/^[\d.]+ ms[\d.]+ times as fast$/);
  await expect(times.nth(1)).toHaveClass("first");
  await expect(times.nth(2)).toContainText("broken.c:1:");

  // Another runner means another race.
  await page.getByRole("button", { name: "Remove" }).last().click();
  await expect(programs).toHaveCount(2);
  await expect(times.nth(0)).toBeEmpty();
});
