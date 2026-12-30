import { test, expect } from "@playwright/test";

for (const language of ["en", "de", "fr", "ar"])
  test(`the search box in the top bar holds its contents in ${language}`, async ({
    page,
  }) => {
    await page.goto(`./?lang=${language}`);
    const box = page.locator(".top .quick");
    for (const width of [1110, 1150, 1200, 1270, 1310, 1440]) {
      await page.setViewportSize({ width, height: 700 });
      await expect(box).toBeVisible();
      const places = await box.evaluate((element) => {
        const place = (part: Element) => {
          const { left, right } = part.getBoundingClientRect();
          return { left, right };
        };
        const bar = element.parentElement!;
        return {
          box: place(element),
          parts: [...element.children].map(place),
          others: [".menubar", ".layout-btns"].map((name) =>
            place(bar.querySelector(name)!),
          ),
        };
      });
      expect(places.parts).toHaveLength(3);
      for (const part of places.parts) {
        expect(part.left).toBeGreaterThan(places.box.left);
        expect(part.right).toBeLessThan(places.box.right);
      }
      // Nothing beside it is covered either.
      for (const other of places.others)
        expect(
          other.right <= places.box.left || other.left >= places.box.right,
        ).toBe(true);
    }
  });
