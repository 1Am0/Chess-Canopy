import { expect, test, type Page } from "@playwright/test";

const sq = (page: Page, s: string) => page.locator(`[data-square="${s}"]`).first();
async function move(page: Page, from: string, to: string) {
  await sq(page, from).click();
  await sq(page, to).click();
}

test("build a chapter on the board, branch, annotate, and it survives a reload", async ({ page }) => {
  await page.goto("/repertoire");
  await page.getByRole("button", { name: "New chapter" }).first().click();
  await page.getByLabel("New chapter name").fill("Italian");
  await page.keyboard.press("Enter");
  for (const [a, b] of [["e2", "e4"], ["e7", "e5"], ["g1", "f3"], ["b8", "c6"], ["f1", "c4"]]) await move(page, a, b);
  await page.getByRole("button", { name: "Previous move" }).click();
  await move(page, "f1", "b5");
  const tree = page.getByTestId("move-tree");
  await expect(tree.getByRole("button", { name: /Bc4/ })).toBeVisible();
  await expect(tree.getByRole("button", { name: /Bb5/ })).toHaveAttribute("aria-current", "true");
  await page.getByRole("button", { name: "Interesting move" }).click();
  await page.getByLabel("Note on this move").fill("Ruy instead");
  await page.getByLabel("Note on this move").blur();
  await page.getByRole("button", { name: "Main line" }).click();

  await page.reload();
  await expect(page.getByRole("button", { name: /^Italian/ })).toBeVisible();
  await expect(tree.getByRole("button", { name: /Bb5!\?/ })).toBeVisible();
  await expect(tree.getByText("Ruy instead")).toBeVisible();
});

test("PGN import keeps every variation, and drill grades your moves", async ({ page }) => {
  await page.goto("/repertoire");
  await page.getByRole("button", { name: "Import" }).first().click();
  await page.getByRole("tab", { name: "PGN" }).click();
  await page.locator("#rep-pgn").fill('[Event "Caro"]\n[Orientation "black"]\n\n1. e4 c6 2. d4 d5 3. e5 (3. Nc3 dxe4) 3... Bf5 *');
  await page.getByRole("button", { name: "Read PGN" }).click();
  await expect(page.getByText("2 lines")).toBeVisible();
  await page.getByRole("button", { name: "Import", exact: true }).last().click();
  // the study's orientation put it on Black
  await expect(page.getByRole("radio", { name: "Repertoire as Black" })).toHaveAttribute("data-state", "on");
  await expect(page.getByTestId("move-tree").getByRole("button", { name: /Nc3/ })).toBeVisible();

  await page.getByRole("button", { name: "Drill Caro" }).click();
  await expect(page.getByRole("heading", { name: "Your move" })).toBeVisible(); // the board played 1. e4
  await move(page, "e7", "e5");
  await expect(page.getByRole("heading", { name: "e5 is not in your repertoire" })).toBeVisible();
  await move(page, "c7", "c6");
  await expect(page.getByRole("heading", { name: "Your move" })).toBeVisible();
  await move(page, "d7", "d5");
  // 3. e5 or 3. Nc3
  await expect(page.getByRole("heading", { name: /Your move|Line complete/ })).toBeVisible();
  if (await page.getByRole("heading", { name: "Your move" }).isVisible()) {
    if (await sq(page, "e5").locator("[data-piece]").count()) await move(page, "c8", "f5");
    else await move(page, "d5", "e4");
  }
  await expect(page.getByRole("heading", { name: "Line complete" })).toBeVisible();
  await expect(page.getByText("Missed").locator("..")).toContainText("1");
});

test("a Lichess study link is validated before fetching", async ({ page }) => {
  await page.goto("/repertoire");
  await page.getByRole("button", { name: "Import" }).first().click();
  await page.getByLabel("Study or chapter link").fill("https://example.com/not-a-study");
  await page.getByRole("button", { name: "Load study" }).click();
  await expect(page.getByRole("alert")).toContainText("Lichess study link");
});
