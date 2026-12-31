import { expect, test } from "@playwright/test";
import { strToU8, zipSync } from "fflate";

test("programs are commands whose output goes to others and into files", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto("./");
  await page.locator('input[type="file"]').setInputFiles({
    name: "project.zip",
    mimeType: "application/zip",
    buffer: Buffer.from(
      zipSync({
        "count.c": strToU8(
          '#include <stdio.h>\n#include <stdlib.h>\nint main(int argc, char **argv) {\n  for (int i = 1; i <= atoi(argv[1]); i++) printf("%d\\n", i);\n}\n',
        ),
        "sum.c": strToU8(
          '#include <stdio.h>\nint main(void) {\n  int n, sum = 0;\n  while (scanf("%d", &n) == 1) sum += n;\n  printf("sum %d\\n", sum);\n}\n',
        ),
      }),
    ),
  });
  await page.getByRole("button", { name: "Open new workspace" }).click();
  await page.locator('[aria-label="Run options"]').click();
  await page.getByRole("menuitem", { name: "Shell", exact: true }).click();

  const command = page.getByRole("textbox", { name: "Command" });
  const screen = page.getByRole("log");
  const run = async (line: string) => {
    await command.fill(line);
    await command.press("Enter");
  };
  await run("count 100 | sum");
  await expect(screen).toContainText("sum 5050", { timeout: 60_000 });

  // Without a pipe, it asks.
  await run("sum");
  const input = page.getByRole("textbox", { name: "Program input" });
  await input.fill("40 2");
  await input.press("Enter");
  await page.getByRole("button", { name: "EOF" }).click();
  await expect(screen).toContainText("sum 42");

  await command.fill("cou");
  await command.press("Tab");
  await expect(command).toHaveValue("count ");
  await run("count 3 > numbers.txt");
  await page.getByRole("button", { name: "Keep in the project" }).click();
  await expect(page.getByText("only here in the shell")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(
    page.locator(".file-row", { hasText: "numbers.txt" }),
  ).toBeVisible();
});
