import { expect, test } from "@playwright/test";
import { importJsonFile, importSampleJson, MANY_GAMES_JSON, mockApis, moveRow, STABILITY_GAMES_JSON, totalGames, trackCspViolations } from "./helpers";
import path from "node:path";

const PGN_SAMPLE = path.join(process.cwd(), "tests/fixtures/golden/sample.pgn");

test.beforeEach(async ({ context }) => {
  await mockApis(context);
});

test("onboarding -> JSON import shows move table and game count", async ({ page }) => {
  const csp = await trackCspViolations(page);
  await importSampleJson(page);
  await expect(page.getByRole("button", { name: /Players:/ })).toContainText("3");
  await expect(totalGames(page)).toHaveText("2");
  await expect(moveRow(page, "e4")).toBeVisible();
  await expect(moveRow(page, "d4")).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Explorer" }).getByText("Starting position", { exact: true })).toBeVisible();
  expect(csp.violations).toEqual([]);
});

test("PGN import (username Hero) shows move rows in the explorer", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /score in every opening/ })).toBeVisible();
  await page.getByRole("tab", { name: "PGN" }).click();
  await page.getByLabel("Drop a .pgn file here").setInputFiles(PGN_SAMPLE);
  await page.getByLabel("Your username in these games").fill("Hero");
  await page.getByRole("button", { name: "Import games" }).click();
  await expect(page.getByRole("grid")).toBeVisible();
  // Explorer trees are per color: at the start (White to move) only Hero's White game counts.
  await expect(moveRow(page, "e4")).toBeVisible();
  await expect(totalGames(page)).toHaveText("1");
  await expect(page.getByRole("complementary", { name: "Explorer" }).getByText("Starting position", { exact: true })).toBeVisible();
});

test("move click updates line, line panel, opening; keyboard nav; reload persists", async ({ page }) => {
  await importSampleJson(page);
  await moveRow(page, "e4").click();
  await expect(page).toHaveURL(/line=e4$/);
  await expect(page.getByRole("region", { name: "Line" })).toContainText("e4");
  await expect(page.getByRole("navigation", { name: "Opening" })).toContainText(/King's Pawn/i);
  await expect(moveRow(page, "e5")).toBeVisible();
  await moveRow(page, "e5").click();
  await expect(page).toHaveURL(/line=e4,e5$/);

  await page.keyboard.press("ArrowLeft");
  await expect(page).toHaveURL(/line=e4$/);
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(/line=e4,e5$/);

  const board = page.getByLabel("Chess board");
  const before = await board.locator("[data-square='a1']").first().boundingBox();
  await page.keyboard.press("f");
  await expect.poll(async () => (await board.locator("[data-square='a1']").first().boundingBox())?.y).not.toBe(before?.y);

  await page.reload();
  await expect(page).toHaveURL(/line=e4,e5$/);
  await expect(page.getByRole("region", { name: "Line" })).toContainText("e5");
  await expect(page.getByRole("button", { name: /Players:/ })).toBeVisible();
  await expect(page.getByRole("grid")).toBeVisible();
});

test("result filter adds chip, changes counts, removable", async ({ page }) => {
  await importSampleJson(page);
  await expect(totalGames(page)).toHaveText("2");
  await page.getByRole("button", { name: "Add filter" }).click();
  await page.getByRole("radiogroup", { name: "Result" }).getByRole("radio", { name: "Win" }).click();
  await page.getByRole("button", { name: "Done" }).click();
  const chips = page.getByLabel("Active filters");
  await expect(chips.getByText("Result: Win")).toBeVisible();
  await expect(totalGames(page)).toHaveText("1");
  await expect(moveRow(page, "d4")).toHaveCount(0);
  await page.getByRole("button", { name: "Remove filter Result: Win" }).click();
  await expect(chips).toHaveCount(0);
  await expect(totalGames(page)).toHaveText("2");
  await expect(moveRow(page, "d4")).toBeVisible();
});

test("chess.com import (mocked) shows progress and adds a player", async ({ page, context }) => {
  await context.unrouteAll();
  await mockApis(context, 700);
  await page.goto("/");
  await page.getByRole("tab", { name: "Chess.com" }).click();
  await page.getByLabel("Username").fill("Hero");
  await page.getByRole("button", { name: "Import games" }).click();
  await expect(page.getByRole("status")).toBeVisible();
  await expect(page.getByRole("grid")).toBeVisible();
  await expect(page.getByText(/Imported 1 new games/)).toBeVisible();
  await page.getByRole("button", { name: /Players:/ }).click();
  await expect(page.getByRole("checkbox", { name: "Hero" })).toBeVisible();
});

test("lichess import (mocked NDJSON) adds a second player", async ({ page }) => {
  await importSampleJson(page);
  await page.getByRole("button", { name: /^Players:/ }).click();
  await page.getByRole("dialog", { name: "Choose players" }).getByRole("button", { name: "Import games" }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByRole("tab", { name: "Lichess" }).click();
  await dlg.getByLabel("Username").fill("Hero");
  await dlg.getByRole("button", { name: "Import games" }).click();
  await expect(page.getByText(/Imported 1 new games/)).toBeVisible();
  await page.getByRole("button", { name: /Players:/ }).click();
  await expect(page.getByRole("checkbox", { name: "Hero" })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "tester" })).toBeVisible();
});

test("import error shows a friendly message", async ({ page, context }) => {
  await context.route("https://api.chess.com/**", (r) => r.fulfill({ status: 404, body: "", headers: { "access-control-allow-origin": "*" } }));
  await page.goto("/");
  await page.getByRole("tab", { name: "Chess.com" }).click();
  await page.getByLabel("Username").fill("nobody");
  await page.getByRole("button", { name: "Import games" }).click();
  await expect(page.getByText("Player not found on Chess.com")).toBeVisible();
});

test("deleting the last player returns to Welcome", async ({ page }) => {
  await importSampleJson(page);
  await page.getByRole("button", { name: /Players:/ }).click();
  await page.getByRole("button", { name: /Manage players/ }).click();
  await page.getByRole("button", { name: "Delete tester" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: /score in every opening/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: /score in every opening/ })).toBeVisible();
});

test("mobile viewport: no horizontal scroll, board visible", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /score in every opening/ })).toBeVisible();
  expect(await page.evaluate(() => document.scrollingElement!.scrollWidth <= window.innerWidth)).toBe(true);
  await importSampleJson(page);
  expect(await page.evaluate(() => document.scrollingElement!.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(page.getByLabel("Chess board")).toBeVisible();
  await expect(page.getByRole("grid")).toBeVisible();
  expect(await page.evaluate(() => document.scrollingElement!.scrollWidth <= window.innerWidth)).toBe(true);
});

test("persisted selection of an unknown player falls back to all", async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem("chess-canopy:v1"))
      localStorage.setItem("chess-canopy:v1", JSON.stringify({ state: { selected: ["lichess:ghost"], filters: {} }, version: 0 }));
  });
  await importSampleJson(page);
  await expect(page.getByRole("button", { name: /Players: All players/ })).toBeVisible();
  await expect(moveRow(page, "e4")).toBeVisible();
});

test("side switch keeps the line, flips board and player strip; White switches back", async ({ page }) => {
  await importSampleJson(page);
  const black = page.getByRole("radio", { name: "View games as Black" });
  const white = page.getByRole("radio", { name: "View games as White" });
  await expect(white).toBeChecked();

  await moveRow(page, "e4").click();
  await expect(page).toHaveURL(/line=e4$/);

  await black.click();
  await expect(black).toBeChecked();
  await expect(white).not.toBeChecked();
  // The line is kept: only the side and board orientation change.
  await expect(page).toHaveURL(/line=e4/);

  // Board orientation follows the side: a1 is now at the top, and the bottom strip is "You · Black".
  const board = page.getByLabel("Chess board");
  const a1 = await board.locator("[data-square='a1']").first().boundingBox();
  const h8 = await board.locator("[data-square='h8']").first().boundingBox();
  expect(a1!.y).toBeLessThan(h8!.y);
  const you = page.getByText("You", { exact: true });
  await expect(you).toBeVisible();
  await expect(page.getByText(/^·\s*Black$/)).toBeVisible();
  const boardBox = await board.boundingBox();
  const youBox = await you.boundingBox();
  expect(youBox!.y).toBeGreaterThan(boardBox!.y + boardBox!.height);

  await white.click();
  await expect(white).toBeChecked();
  await expect(black).not.toBeChecked();
  await expect(page.getByText(/^·\s*White$/)).toBeVisible();
  const a1w = await board.locator("[data-square='a1']").first().boundingBox();
  const h8w = await board.locator("[data-square='h8']").first().boundingBox();
  expect(a1w!.y).toBeGreaterThan(h8w!.y);
});

test("filters sheet has no Color control", async ({ page }) => {
  await importSampleJson(page);
  await page.getByRole("button", { name: "Add filter" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("radiogroup", { name: "Result" })).toBeVisible();
  await expect(dialog.getByRole("radiogroup", { name: /colou?r/i })).toHaveCount(0);
  await expect(dialog.getByText(/^Colou?r$/)).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: /colou?r/i })).toHaveCount(0);
  await page.getByRole("button", { name: "Done" }).click();
});

test("line panel lists moves with numbers; clicking a move rewinds; Reset returns to start", async ({ page }) => {
  await importSampleJson(page);
  await moveRow(page, "e4").click();
  await moveRow(page, "e5").click();
  await expect(page).toHaveURL(/line=e4,e5$/);

  const line = page.getByRole("region", { name: "Line" });
  await expect(line.getByRole("listitem").first()).toHaveText(/^1\.\s*e4\s*e5$/);
  await expect(line.getByRole("button", { name: "e5", exact: true })).toHaveAttribute("aria-current", "step");

  await line.getByRole("button", { name: "e4", exact: true }).click();
  await expect(page).toHaveURL(/line=e4$/);
  await expect(line.getByRole("button", { name: "e4", exact: true })).toHaveAttribute("aria-current", "step");
  // The undone move stays in the panel as the redo branch.
  await expect(line.getByRole("button", { name: "e5", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Reset to start" }).click();
  await expect(page).not.toHaveURL(/line=/);
  await expect(line.getByRole("button", { name: "Start", exact: true })).toHaveAttribute("aria-current", "step");
  await expect(line.getByRole("button", { name: "e4", exact: true })).not.toHaveAttribute("aria-current", "step");
});

test("every move is listed, including the uncommon ones", async ({ page }) => {
  await importJsonFile(page, MANY_GAMES_JSON, "tester");
  for (const m of ["e4", "d4", "c4", "Nf3", "b3"]) await expect(moveRow(page, m)).toBeVisible();
  await expect(page.getByRole("button", { name: /rare move/ })).toHaveCount(0);
});

test("copy share link shows a Copied toast", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await importSampleJson(page);
  await moveRow(page, "e4").click();
  await page.getByRole("button", { name: "Copy share link" }).click();
  await expect(page.getByText("Copied", { exact: true })).toBeVisible();
  const copied = new URL(await page.evaluate(() => navigator.clipboard.readText()));
  expect(copied.searchParams.get("line")).toBe("e4");
  expect(copied.searchParams.get("side")).toBe("white");
});

test("mobile: the line strip stays visible next to the move table without horizontal scroll", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await importSampleJson(page);
  const noHScroll = () => page.evaluate(() => document.scrollingElement!.scrollWidth <= window.innerWidth);
  const line = page.getByRole("region", { name: "Line" });

  await moveRow(page, "e4").click();
  await expect(line).toBeVisible();
  await expect(line.getByRole("button", { name: "e4", exact: true })).toBeVisible();
  await expect(page.getByRole("grid")).toBeVisible();
  await expect(page.getByRole("tab", { name: "Line" })).toHaveCount(0);
  expect(await noHScroll()).toBe(true);
});

/** Count the audio nodes the page creates, so tests can tell whether (and what) something played. */
async function countAudio(page: import("@playwright/test").Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __audio: { osc: number; noise: number }; AudioContext: typeof AudioContext };
    w.__audio = { osc: 0, noise: 0 };
    const proto = w.AudioContext.prototype;
    const osc = proto.createOscillator;
    const src = proto.createBufferSource;
    proto.createOscillator = function (this: AudioContext) {
      w.__audio.osc++;
      return osc.call(this);
    };
    proto.createBufferSource = function (this: AudioContext) {
      w.__audio.noise++;
      return src.call(this);
    };
  });
  return () => page.evaluate(() => (window as unknown as { __audio: { osc: number; noise: number } }).__audio);
}

test("moves make sounds, the mute button silences them, and loading a ?line= URL is silent", async ({ page }) => {
  const audio = await countAudio(page);
  await importSampleJson(page);
  await page.goto("/?line=e4,e5");
  await expect(page.getByRole("grid")).toBeVisible();
  await page.waitForTimeout(1000);
  expect(await audio()).toEqual({ osc: 0, noise: 0 }); // restoring a line never plays

  await moveRow(page, "Nf3").click();
  await expect.poll(async () => (await audio()).noise).toBe(1); // a plain move: one tap
  await page.keyboard.press("ArrowLeft");
  await expect.poll(async () => (await audio()).noise).toBe(2); // stepping back: a soft tap

  // Mute (in the Settings menu): no more sound.
  const settings = page.getByRole("button", { name: "Settings" });
  const mute = page.getByRole("menuitemcheckbox", { name: "Mute move sounds" });
  const isMuted = async (v: "true" | "false") => {
    await settings.click();
    await expect(mute).toHaveAttribute("aria-checked", v);
    await page.keyboard.press("Escape");
  };
  await isMuted("false");
  await settings.click();
  await mute.click();
  await isMuted("true");
  const muted = await audio();
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(300);
  expect(await audio()).toEqual(muted);

  // Unmute (plays a confirmation tap); the Lichess "standard" recordings are the only set.
  const requested: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/sounds/")) requested.push(new URL(r.url()).pathname);
  });
  await settings.click();
  await mute.click();
  await isMuted("false");
  expect(requested.every((u) => u.startsWith("/sounds/standard/"))).toBe(true);

  // Muting is remembered across a reload.
  await settings.click();
  await mute.click();
  await page.reload();
  await isMuted("true");
});

test("line strip is a single scrolling row: long lines scroll sideways, never wrap or grow", async ({ page }) => {
  await importJsonFile(page, STABILITY_GAMES_JSON, "tester");
  const white = page.getByRole("radio", { name: "View games as White" });
  await white.click();
  await expect(white).toBeChecked();
  await expect(page.locator("tbody tr[id^=move-row-]").first()).toBeVisible();
  const line = page.getByRole("region", { name: "Line" });
  const before = await line.boundingBox();
  // Play as many plies as the dataset allows by always taking the top row.
  const plies = line.locator("ol button");
  let played = 0;
  for (let ply = 1; ply <= 14; ply++) {
    const rows = page.locator("tbody tr[id^=move-row-]");
    await expect(rows.first()).toBeVisible();
    await rows.first().click();
    await expect.poll(() => plies.count()).toBe(ply);
    played = ply;
    // Wait until the next position's result is in (the table is not busy) before continuing.
    await expect(page.getByTestId("explorer-region").locator("[aria-busy=true]")).toHaveCount(0);
  }
  expect(played).toBeGreaterThan(4);
  const after = await line.boundingBox();
  expect(after!.height).toBeCloseTo(before!.height, 0);
  expect(after!.y).toBeCloseTo(before!.y, 0);
  // The strip scrolls smoothly, so poll until the current move has settled into view.
  const stripState = () =>
    line.evaluate((el) => {
      const sc = el.querySelector("div")!;
      const buttons = [...el.querySelectorAll<HTMLElement>("ol button")];
      const cur = el.querySelector<HTMLElement>('[data-current="true"]')!.getBoundingClientRect();
      const box = sc.getBoundingClientRect();
      return {
        overflows: sc.scrollWidth > sc.clientWidth,
        oneRow: new Set(buttons.map((b) => Math.round(b.getBoundingClientRect().top))).size === 1,
        currentVisible: cur.left >= box.left - 1 && cur.right <= box.right - 24,
      };
    });
  expect((await stripState()).oneRow).toBe(true);
  await expect.poll(async () => (await stripState()).currentVisible).toBe(true);
  // Stepping back to the start scrolls the strip back to its beginning.
  await page.getByRole("button", { name: "Reset to start" }).click();
  await expect.poll(() => line.evaluate((el) => el.querySelector("div")!.scrollLeft)).toBe(0);
});

test("clicking the already-active White side before the first summary is not overridden by the auto pick", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "JSON" }).click();
  await page.getByLabel("Drop a JSON file exported by the Python CLI").setInputFiles(path.join(process.cwd(), "e2e/fixtures/black_heavy.json"));
  await page.getByLabel(/Player label/).fill("tester");
  await page.getByRole("button", { name: "Import games" }).click();
  const white = page.getByLabel("View games as White");
  await white.waitFor({ state: "visible" });
  await white.click(); // White is the default: clicking it must still count as an explicit choice
  await expect(page.getByRole("grid")).toBeVisible();
  await page.waitForTimeout(1000);
  await expect(white).toHaveAttribute("aria-checked", "true");
  await expect(page.getByLabel("View games as Black")).toHaveAttribute("aria-checked", "false");
});

test("games list shows the games at the position; the split between moves and games is draggable and remembered", async ({ page }) => {
  await importSampleJson(page);
  const games = page.getByRole("list", { name: "Games at this position" });
  await expect(games.getByRole("listitem")).toHaveCount(2);
  await expect(totalGames(page)).toHaveText("2");
  await moveRow(page, "e4").click();
  await expect(games.getByRole("listitem")).toHaveCount(1);

  const handle = page.getByRole("separator", { name: "Resize the moves and games lists" });
  const before = Number(await handle.getAttribute("aria-valuenow"));
  const box = (await handle.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y - 120, { steps: 6 });
  await page.mouse.up();
  const dragged = Number(await handle.getAttribute("aria-valuenow"));
  expect(dragged).toBeGreaterThan(before);

  await handle.focus();
  await page.keyboard.press("ArrowDown");
  const keyed = Number(await handle.getAttribute("aria-valuenow"));
  expect(keyed).toBeLessThan(dragged);
  // the arrow key resized the split and did not step back through the line
  await expect(page.getByRole("region", { name: "Line" }).getByRole("button", { name: "e4", exact: true })).toHaveAttribute("aria-current", "step");

  await page.reload();
  await expect(page.getByRole("separator", { name: "Resize the moves and games lists" })).toHaveAttribute("aria-valuenow", String(keyed));
});
