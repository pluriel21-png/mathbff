import { expect, test } from "@playwright/test";

test("opens the local content workspace", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("main")).toBeVisible();
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Atelier de contenus",
    }),
  ).toBeVisible();
});
