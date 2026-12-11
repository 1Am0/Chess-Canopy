import { expect, test, type Page } from "@playwright/test";
import { importSampleJson } from "./helpers";

// master games: a fixed answer for every position (the real explorer is not asked from tests)
test.beforeEach(async ({ context }) => {
  await context.route("https://explorer.lichess.org/masters**", (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: {
        white: 4000,
        draws: 4000,
        black: 2000,
        moves: [
          { uci: "g1f3", san: "Nf3", white: 3000, draws: 2000, black: 1000 },
          { uci: "b1c3", san: "Nc3", white: 500, draws: 500, black: 1000 },
        ],
        topGames: [],
      },
    }),
  );
  // cloud evaluations: the same answer for every position
  await context.route("https://lichess.org/api/cloud-eval**", (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { depth: 40, pvs: [{ moves: "g1f3 b8c6", cp: 30 }, { moves: "b1c3 b8c6", cp: 10 }] },
    }),
  );
});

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
  await page.getByRole("button", { name: "Annotate move" }).click();
  await page.getByRole("menuitemcheckbox", { name: /Interesting move/ }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Annotation: !?" })).toBeVisible();
  await page.getByLabel("Note on this move").fill("Ruy instead");
  await page.getByLabel("Note on this move").blur();
  await page.getByRole("button", { name: "Move options" }).click();
  await page.getByRole("menuitem", { name: "Make main line" }).click();

  await page.reload();
  await expect(page.getByRole("combobox", { name: "Chapter" })).toContainText("Italian");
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
  await page.getByRole("button", { name: "Import 1 chapter" }).click();
  // the study's orientation put it on Black
  await expect(page.getByRole("radio", { name: "Repertoire as Black" })).toHaveAttribute("data-state", "on");
  await expect(page.getByTestId("move-tree").getByRole("button", { name: /Nc3/ })).toBeVisible();

  await page.getByRole("button", { name: "Chapter options" }).click();
  await page.getByRole("menuitem", { name: "Drill this chapter" }).click();
  await expect(page.getByRole("heading", { name: "Your move" })).toBeVisible(); // the board played 1. e4
  await move(page, "e7", "e5");
  await expect(page.getByRole("heading", { name: "e5 is not in your repertoire" })).toBeVisible();
  await move(page, "c7", "c6");
  await expect(page.getByRole("heading", { name: "Your move" })).toBeVisible();
  await move(page, "d7", "d5");
  // the board answers 3. e5 or 3. Nc3 after a short pause
  await expect(page.getByRole("img", { name: /Position after 3\./ })).toBeVisible();
  {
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

test("connect Lichess, filter and pick several studies, choose chapters, import", async ({ page }) => {
  const pgn = (name: string, moves: string) => `[Event "${name}"]\n[ChapterName "${name}"]\n[Orientation "white"]\n\n${moves} *\n\n`;
  let auth = "";
  await page.route("https://lichess.org/oauth?**", (route) => {
    const u = new URL(route.request().url());
    expect(u.searchParams.get("scope")).toBe("study:read");
    expect(u.searchParams.get("code_challenge_method")).toBe("S256");
    const back = `${u.searchParams.get("redirect_uri")}?code=abc&state=${u.searchParams.get("state")}`;
    return route.fulfill({ status: 302, headers: { location: back } });
  });
  await page.route("https://lichess.org/api/token", (route) => route.fulfill({ json: { token_type: "Bearer", access_token: "lio_test", expires_in: 3600 } }));
  await page.route("https://lichess.org/api/account", (route) => route.fulfill({ json: { id: "tester", username: "Tester" } }));
  await page.route("https://lichess.org/api/study/by/**", (route) =>
    route.fulfill({
      body: [
        { id: "s1", name: "Sicilian Alapin", updatedAt: Date.now(), topics: ["Sicilian"] },
        { id: "s2", name: "Caro-Kann Advance", updatedAt: Date.now() - 86_400_000 * 3, topics: ["Caro"] },
        { id: "s3", name: "Endgames", updatedAt: 1, topics: [] },
      ].map((r) => JSON.stringify(r)).join("\n"),
    }),
  );
  await page.route("https://lichess.org/api/study/member**", (route) => route.fulfill({ body: JSON.stringify({ id: "s4", name: "Club prep", updatedAt: 5, topics: [] }) }));
  await page.route("https://lichess.org/api/study/*.pgn**", (route) => {
    auth = route.request().headers()["authorization"] ?? "";
    const id = new URL(route.request().url()).pathname.split("/").pop();
    const body = id === "s1.pgn" ? pgn("Alapin main", "1. e4 c5 2. c3 d5") + pgn("Alapin Nf6", "1. e4 c5 2. c3 Nf6") : pgn("Advance", "1. e4 c6 2. d4 d5 3. e5");
    return route.fulfill({ body });
  });

  await page.goto("/repertoire");
  await page.getByRole("button", { name: "Import" }).first().click();
  await page.getByRole("tab", { name: "My studies" }).click();
  await page.getByRole("button", { name: "Connect Lichess" }).click();

  // back from Lichess: the dialog reopens on the studies list
  await expect(page.getByText("Connected as")).toContainText("Tester");
  await expect(page).not.toHaveURL(/code=/);
  const list = page.getByRole("list", { name: "Your studies" });
  await expect(list.getByRole("listitem")).toHaveCount(4);
  await page.getByRole("button", { name: "Shared with me" }).click();
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await page.getByRole("button", { name: "All", exact: true }).click();
  await page.getByLabel("Filter studies").fill("caro");
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await page.getByRole("checkbox", { name: "Caro-Kann Advance" }).click();
  await page.getByLabel("Filter studies").fill("");
  await page.getByRole("button", { name: "Sicilian" }).click();
  await page.getByRole("checkbox", { name: "Sicilian Alapin" }).click();
  await page.getByRole("button", { name: "Load 2 studies" }).click();

  expect(auth).toBe("Bearer lio_test");
  await expect(page.getByText("3 of 3 selected")).toBeVisible();
  await page.getByRole("checkbox", { name: "Alapin Nf6" }).click();
  await page.getByRole("button", { name: "Import 2 chapters" }).click();
  await page.getByRole("combobox", { name: "Chapter" }).click();
  await expect(page.getByRole("option", { name: /^Alapin main/ })).toBeVisible();
  await expect(page.getByRole("option", { name: /^Advance/ })).toBeVisible();
  await expect(page.getByRole("option", { name: /^Alapin Nf6/ })).toHaveCount(0);
});

test("Name from openings names chapters where their lines split, and names stay editable", async ({ page }) => {
  await page.goto("/repertoire");
  await page.getByRole("button", { name: "Import" }).first().click();
  await page.getByRole("tab", { name: "PGN" }).click();
  await page
    .locator("#rep-pgn")
    .fill(
      '[Event "Ch 1"]\n\n1. e4 c5 2. Nf3 d6 3. c3 Nf6 (3... Nc6) *\n\n[Event "Ch 2"]\n\n1. e4 c5 2. Nf3 e6 3. c3 d5 (3... Nf6 4. e5 Nd5) *\n\n[Event "Ch 3"]\n\n1. e4 (1. d4) *',
    );
  await page.getByRole("button", { name: "Read PGN" }).click();
  await page.getByRole("button", { name: "Name from openings" }).click();
  await expect(page.getByLabel("Name of chapter 1")).toHaveValue("Sicilian Defense: Delayed Alapin Variation, with d6");
  await expect(page.getByLabel("Name of chapter 2")).toHaveValue("Sicilian Defense: Delayed Alapin Variation, with e6");
  await expect(page.getByLabel("Name of chapter 3")).toHaveValue("Ch 3"); // splits on move one: no name
  await page.getByLabel("Name of chapter 2").fill("Delayed Alapin e6");
  await page.getByRole("button", { name: "Import 3 chapters" }).click();
  await page.getByRole("combobox", { name: "Chapter" }).click();
  await expect(page.getByRole("option", { name: "Sicilian Defense: Delayed Alapin Variation, with d6" })).toBeVisible();
  await expect(page.getByRole("option", { name: "Delayed Alapin e6" })).toBeVisible();
});

test("drilling all chapters asks shared lines once and counts each move once", async ({ page }) => {
  await page.goto("/repertoire");
  await page.getByRole("button", { name: "Import" }).first().click();
  await page.getByRole("tab", { name: "PGN" }).click();
  await page.locator("#rep-pgn").fill('[Event "d6"]\n\n1. e4 c5 2. Nf3 d6 3. c3 *\n\n[Event "e6"]\n\n1. e4 c5 2. Nf3 e6 3. c3 *');
  await page.getByRole("button", { name: "Read PGN" }).click();
  await page.getByRole("button", { name: "White", exact: true }).click();
  await page.getByRole("button", { name: "Import 2 chapters" }).click();
  // e4 and Nf3 are shared: 4 moves, not 6
  await page.getByRole("button", { name: /^Drill/ }).click();
  await expect(page.getByText("4 moves · 4 due")).toBeVisible();
  await move(page, "e2", "e4");
  await expect(page.getByRole("heading", { name: "Your move" })).toBeVisible();
  await move(page, "g1", "f3");
  await expect(page.getByRole("img", { name: /after 2\.\.\./ })).toBeVisible();
  await move(page, "c2", "c3");
  await expect(page.getByRole("heading", { name: "Line complete" })).toBeVisible();
  await expect(page.getByText("4 moves · 1 due")).toBeVisible(); // only the other line's 3.c3 is left
  // next line: e4 and Nf3 were asked already, so the board plays them and asks only 3.c3
  await page.getByRole("button", { name: "Next line" }).click();
  await expect(page.getByRole("img", { name: /after 2\.\.\./ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your move" })).toBeVisible();
  await move(page, "c2", "c3");
  await expect(page.getByRole("heading", { name: "Line complete" })).toBeVisible();
  await page.getByRole("button", { name: "Next line" }).click();
  await expect(page.getByRole("heading", { name: "Every move reviewed" })).toBeVisible();
});

test("the chapter picker adds chapters, and Delete all chapters resets both sides", async ({ page }) => {
  await page.goto("/repertoire");
  await page.getByRole("button", { name: "New chapter" }).first().click();
  await page.getByLabel("New chapter name").fill("One");
  await page.keyboard.press("Enter");
  await move(page, "e2", "e4");
  // a second chapter from the picker itself
  await page.getByRole("combobox", { name: "Chapter" }).click();
  await page.getByRole("option", { name: "New chapter" }).click();
  await page.getByLabel("New chapter name").fill("Two");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("combobox", { name: "Chapter" })).toContainText("Two");
  await page.getByRole("radio", { name: "Repertoire as Black" }).click();
  await page.getByRole("button", { name: "New chapter" }).first().click();
  await page.getByLabel("New chapter name").fill("Three");
  await page.keyboard.press("Enter");

  await page.getByRole("button", { name: "Chapter options" }).click();
  await page.getByRole("menuitem", { name: /Delete all chapters/ }).click();
  await expect(page.getByText("Delete all 3 chapters (White and Black) and your drill history?")).toBeVisible();
  await page.getByRole("button", { name: "Delete all" }).click();
  await expect(page.getByText("No black openings yet")).toBeVisible();
  // Undo brings everything back; delete again for good
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("combobox", { name: "Chapter" })).toContainText("Three");
  await page.getByRole("button", { name: "Chapter options" }).click();
  await page.getByRole("menuitem", { name: /Delete all chapters/ }).click();
  await page.getByRole("button", { name: "Delete all" }).click();
  await expect(page.getByText("No black openings yet")).toBeVisible();
  await page.reload();
  await page.getByRole("radio", { name: "Repertoire as White" }).click();
  await expect(page.getByText("No white openings yet")).toBeVisible();
});

test("deleting a line or a chapter can be undone, and due moves show on the Repertoire link", async ({ page }) => {
  await page.goto("/repertoire");
  await page.getByRole("button", { name: "New chapter" }).first().click();
  await page.getByLabel("New chapter name").fill("Italian");
  await page.keyboard.press("Enter");
  for (const [a, b] of [["e2", "e4"], ["e7", "e5"], ["g1", "f3"]]) await move(page, a, b);
  const tree = page.getByTestId("move-tree");
  // your two White moves are new, so both are due
  await expect(page.getByRole("link", { name: "Repertoire, 2 due" })).toBeVisible();

  await tree.getByRole("button", { name: /e5/ }).click();
  await page.getByRole("button", { name: "Move options" }).click();
  await page.getByRole("menuitem", { name: "Delete from here" }).click();
  await expect(tree.getByRole("button", { name: /Nf3/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Repertoire, 1 due" })).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(tree.getByRole("button", { name: /Nf3/ })).toBeVisible();

  await page.getByRole("button", { name: "Chapter options" }).click();
  await page.getByRole("menuitem", { name: "Delete chapter" }).click();
  await expect(page.getByText("No white openings yet")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("combobox", { name: "Chapter" })).toContainText("Italian");
  await page.reload();
  await expect(tree.getByRole("button", { name: /Nf3/ })).toBeVisible();
});

test("back up, wipe, and restore brings the repertoire back", async ({ page }) => {
  await page.goto("/repertoire");
  await page.getByRole("button", { name: "New chapter" }).first().click();
  await page.getByLabel("New chapter name").fill("Kept");
  await page.keyboard.press("Enter");
  await move(page, "e2", "e4");

  await page.getByRole("button", { name: "Settings" }).first().click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: "Back up data" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^chess-canopy-backup-\d{4}-\d{2}-\d{2}\.json(\.gz)?$/);
  const file = await download.path();

  await page.getByRole("button", { name: "Chapter options" }).click();
  await page.getByRole("menuitem", { name: /Delete all chapters/ }).click();
  await page.getByRole("button", { name: "Delete all" }).click();
  await expect(page.getByText("No white openings yet")).toBeVisible();

  await page.getByRole("button", { name: "Settings" }).first().click();
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("menuitem", { name: /Restore from backup/ }).click()]);
  await chooser.setFiles(file);
  const dialog = page.getByRole("dialog", { name: "Restore this backup?" });
  await expect(dialog).toContainText("1 repertoire chapter");
  await dialog.getByRole("button", { name: "Restore" }).click();
  await expect(page.getByRole("combobox", { name: "Chapter" })).toContainText("Kept");
});

test("right-click a move for its options", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/repertoire");
  await page.getByRole("button", { name: "New chapter" }).first().click();
  await page.getByLabel("New chapter name").fill("Italian");
  await page.keyboard.press("Enter");
  for (const [a, b] of [["e2", "e4"], ["e7", "e5"], ["g1", "f3"]]) await move(page, a, b);
  await page.getByRole("button", { name: "Previous move" }).click();
  await move(page, "f1", "c4");
  const tree = page.getByTestId("move-tree");

  await tree.getByRole("button", { name: /Bc4/ }).click({ button: "right" });
  const menu = page.getByRole("menu", { name: "Move Bc4" });
  await menu.getByRole("menuitem", { name: "Make main line" }).click();
  await tree.getByRole("button", { name: /e5/ }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Copy line as PGN" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("1. e4 e5");

  await tree.getByRole("button", { name: /Nf3/ }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Annotate" }).click();
  await page.getByRole("menuitemcheckbox", { name: /Good move/ }).click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(tree.getByRole("button", { name: /Nf3!/ })).toBeVisible();

  await tree.getByRole("button", { name: /Nf3/ }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete from here" }).click();
  await expect(tree.getByRole("button", { name: /Nf3/ })).toHaveCount(0);
  await expect(tree.getByRole("button", { name: /Bc4/ })).toBeVisible();
});

test("moves make sounds on the Repertoire page too", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __taps: number; AudioContext: typeof AudioContext };
    w.__taps = 0;
    const src = w.AudioContext.prototype.createBufferSource;
    w.AudioContext.prototype.createBufferSource = function (this: AudioContext) {
      w.__taps++;
      return src.call(this);
    };
  });
  const taps = () => page.evaluate(() => (window as unknown as { __taps: number }).__taps);
  await page.goto("/repertoire");
  await page.getByRole("button", { name: "New chapter" }).first().click();
  await page.getByLabel("New chapter name").fill("Sounds");
  await page.keyboard.press("Enter");
  await move(page, "e2", "e4");
  await expect.poll(taps).toBeGreaterThan(0);
  const after = await taps();
  await page.getByRole("button", { name: "Previous move" }).click();
  await expect.poll(taps).toBeGreaterThan(after);
});

test("your games against the repertoire: your deviations, and + adds the move", async ({ page }) => {
  await importSampleJson(page); // White: 1.e4 e5 2.Nf3 Nc6 (won) and 1.d4 (lost); Black: 1.Nf3
  await page.goto("/repertoire");
  await page.getByRole("button", { name: "New chapter" }).first().click();
  await page.getByLabel("New chapter name").fill("Open games");
  await page.keyboard.press("Enter");
  for (const [a, b] of [["e2", "e4"], ["e7", "e5"], ["g1", "f3"], ["d7", "d6"]]) await move(page, a, b);

  await page.getByRole("button", { name: "Your games" }).click();
  const view = page.getByTestId("games-view");
  await expect(view).toContainText("1 of your 2 White games used this repertoire");
  await expect(view).toContainText("Your opponents played 1 reply you have no answer for");
  const left = view.locator('[data-section="you-left"]');
  await expect(left).toContainText("You played 1.d4, prep is 1.e4");

  // + adds 1.d4 to the chapter as a side line and shows it in the tree
  await left.getByRole("button", { name: /Add 1\.d4/ }).click();
  await expect(page.getByTestId("move-tree").getByRole("button", { name: /d4/ })).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("region", { name: "Selected move" })).toContainText("1 game");
  await expect(page.getByTestId("masters-here")).toContainText("masters 10k");
  await expect(page.getByTestId("masters-here")).toContainText("60%");
  await expect(page.getByTestId("eval-here")).toContainText("+0.3");
  await page.getByRole("button", { name: "Your games" }).click();
  await expect(view.locator('[data-section="you-left"]')).toHaveCount(0);
});

test("Unprepared lines goes through whole openings one position at a time", async ({ page }) => {
  await page.goto("/repertoire");
  await page.getByRole("button", { name: "New chapter" }).first().click();
  await page.getByLabel("New chapter name").fill("Open games");
  await page.keyboard.press("Enter");
  for (const [a, b] of [["e2", "e4"], ["e7", "e5"]]) await move(page, a, b);

  await page.getByRole("link", { name: /Unprepared lines, \d+/ }).click();
  await expect(page).toHaveURL(/\/unprepared/);
  const panel = page.getByTestId("unprepared");
  const family = (await panel.locator(".kicker").first().textContent())!.trim();
  expect(family.length).toBeGreaterThan(0);
  // master games for the position, and per move
  await expect(panel.getByTestId("masters-gap")).toContainText("masters 10k games");
  await expect(panel.getByRole("list")).toContainText("6k");
  await expect(panel.getByTestId("eval-gap")).toContainText("eval +0.3");
  await expect(panel.getByRole("list").getByRole("button").first()).toContainText("+0.3"); // Nf3, from the multi-PV answer

  // answer with the main move: it is saved to "vs <opening>" and the next position stays in that opening, deeper
  const before = (await panel.locator("h2").textContent())!;
  await panel.getByRole("list").getByRole("button").first().click();
  await expect(panel).toContainText(`to “vs ${family}”`);
  await expect(panel.locator(".kicker").first()).toHaveText(family);
  const after = (await panel.locator("h2").textContent())!;
  expect(after).not.toBe(before);
  expect(after.length).toBeGreaterThan(before.length);

  // skipping the opening moves on to another one
  await panel.getByRole("button", { name: `Skip ${family}` }).click();
  await expect(panel.locator(".kicker").first()).not.toHaveText(family);
  await expect(panel).toContainText("skipped");

  // the answer is in the repertoire
  await page.getByRole("link", { name: "Repertoire" }).first().click();
  await page.getByRole("combobox").first().click();
  await expect(page.getByRole("option", { name: new RegExp(`vs ${family}`) })).toBeVisible();
});
