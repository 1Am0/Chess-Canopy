# UX research and the changes it led to

December 2026. Goal from the owner: minimal, uncluttered, always clear what to do
next and what the options are, no popups steering people around, and a welcome
page that looks professional and shows what the app actually does.

## What was looked at

**Guidance**

- Nielsen Norman Group:
  - Empty states ("Designing Empty States in Complex Applications"): an empty
    screen should say what state the system is in, teach in context and offer a
    direct way to the next step, never a bare "No records". Never show "nothing
    here" while data is still loading.
  - Onboarding tutorials and deck-of-cards walkthroughs: most people skip them
    and they do not make people better at the task. Prefer help in context
    ("pull" help the user asks for over "push" tips). Anything taught once must
    also stay in the interface.
  - Progressive disclosure: show the few things most people need, keep the rest
    one step away, and stop at two levels.
  - Indicators, validations and notifications: a toast is fine for passive news
    that needs no action. It is the wrong place for anything the user must act
    on or for errors that belong next to a field. Toasts far from where the user
    is looking get missed.
  - Menu design and timing for hidden content: hover-opened menus trigger by
    accident when the pointer only passes over them. Wait about 0.3 to 0.5 s of
    hover before opening, close promptly on leave, and never delay keyboard focus.
- Refactoring UI (Wathan and Schoger): hierarchy does most of the work. Give
  each screen one obvious primary action, de-emphasise secondary ones, and use
  labels only when the content cannot speak for itself.
- Laws of UX: Hick's law (fewer, clearer choices decide faster), Jakob's law
  (people expect your site to work like the ones they already use), Von
  Restorff (the one thing that differs is the one noticed: keep one accent per
  screen).
- 2025 to 2026 landing-page reviews (Unbounce data via Flighted, SaaSHero,
  Design Pixil, Spike): a specific outcome-led headline in the reader's words,
  one supporting sentence, one primary call to action, and real product UI
  rather than abstract illustrations. Pages with a single CTA convert better
  than pages with competing links. On phones the CTA should be full width.

**Products**

- **Lichess** (analysis board, study, opening explorer): no marketing page in
  front of the tool; dense but calm; data first; praised by users for being
  clean and ad-free.
- **OpeningTree.com**: the tool is the landing page. A numbered stepper on the
  right (1 Select a source, 2 Player details, 3 Colour and filters) makes the
  next step obvious without any popup.
- **Chessbook**: hero is a live chessboard, copy "Build your repertoire, find
  the gaps, memorise with spaced repetition. Free to start, no signup". Reddit
  threads comparing trainers single out its interface as the cleanest.
- **ChessTempo** (opening trainer tree): a compact, foldable variation tree with
  guide lines; the reference used for the repertoire tree earlier.
- **Linear**: one sentence of positioning, two buttons (one primary), then a
  large real screenshot of the product. Nothing decorative competes with it.

## What the audit found

Screens checked: welcome, explorer, repertoire (empty and filled), import
dialogs, filter sheet, toasts; desktop and phone; light and dark.

1. **Welcome page** looked like a scrapbook: tape, roman-numeral steps, a
   handwritten note, and a ribbon "specimen plate" of a view that no longer
   exists. The headline did not say what you get. Nothing told people the
   repertoire works without importing games.
2. **Decoration everywhere:** two strips of tape on every sheet, tape on every
   menu, select and dialog. On phones the tape overlapped the tab row.
3. **Toasts** were large tilted sticky notes with a pencilled word ("Noted"),
   bottom right on desktop, where they covered the repertoire's notes box and on
   phones a third of the move table.
4. **Jargon kickers** over dialog titles ("Accession", "Collection register",
   "Sampling criteria", "Key to symbols", "Add lines") added a line of reading
   and no information.
5. **Cryptic label:** "d75" under the eval bar (engine depth).
6. **Repertoire, empty:** the toolbar showed "No chapters yet" plus New, Import
   and a disabled Drill button, directly above an empty state with the same two
   buttons.
7. **Dark mode bug:** score chips ("50%") were light text on a light pastel chip,
   hard to read.
8. **Import preview:** the side was shown as a chess-king glyph that rendered as
   "•" in the mono font.
9. **Sidebar rail** opened on any hover, so a pointer resting near the left edge
   on load, or crossing it, threw the 224 px rail over the page.

## What changed (branch `claude/ux-refresh`)

- **Welcome page, rebuilt.**
  - Headline: "See how you really score in every opening you play", one
    supporting sentence.
  - The import form is the single primary action, on one plain sheet.
  - Under it, one quiet line for the second path: "Only want to prepare lines?
    Build a repertoire. No games needed." and the privacy line.
  - On the right, a still example of the real explorer: the board after 1.e4 c5
    and the next-move table with results bars and score chips, labelled
    Example.
  - Three short feature lines (Explore, Build a repertoire, Drill) with the same
    icons the app uses for them.
  - Removed: the ribbon specimen plate, the handwritten note, tape, roman
    numerals and the entrance animation.
- **Tape removed** from the explorer and repertoire sheets, the board mat, the
  filter sheet, menus, selects, popovers and dialogs.
- **Toasts** are now small, flat cards in the sheet colour with a hairline
  border, at the top centre on desktop (over the top edge of the board, never
  over the table, notes or a dialog's buttons) and bottom centre on phones. No
  tilt, no tape, no pencilled title.
- **Dialog kickers** removed; titles stand alone.
- **Eval depth** label removed from under the bar; depth stays in the bar's
  tooltip and accessible label.
- **Empty repertoire** shows only the empty state and its two actions; the
  toolbar appears once there is a chapter (or while naming the first one).
- **Score chips** keep dark digits in dark mode.
- **Import preview** writes "White" / "Black" instead of the king glyph.
- **Rail hover intent:** opening on plain hover waits 250 ms and closing is
  immediate. Keyboard focus and open menus still open it at once, and nothing
  changes under reduced motion.

## Not changed, and why

- **No tour, coach marks or "what's new" popups.** The research is consistent
  that these get skipped; the empty states and inline hints ("Play a move to
  start", "Play the first move on the board…", "Find your move. The board
  answers for the opponent.") already teach in place.
- **Paper texture, serif type, board style and colours** stay: they are the
  app's identity and, unlike the tape, they do not sit on top of content.
- **Explorer header lines** (opening name, filter summary, move line) were left
  as they are: each answers a different question and they have fixed heights
  the layout tests guard.

## Ideas for later

- A "Continue where you left off" line on the welcome page for returning users
  whose data was imported under another address (pairs with Back up / Restore).
- Show the repertoire's coverage of your actual games once the comparison
  feature exists, in the empty space under the move table.
- A single "What's due today" count on the rail's Repertoire icon.

## Follow-up: the sidebar

The owner felt the rail had too many buttons. Research checked before acting on it:

- **chess.com** keeps its left sidebar to the main sections (Play, Puzzles, Learn,
  Watch, News, Social, More) and puts preferences behind a cog at the foot of the
  sidebar; move sound, for example, lives on its Board & Pieces settings page.
- **Lichess** has six section menus in its top bar; sound, theme and board
  preferences are in the menu under your name, top right.
- **NN/g, Utility navigation:** secondary tools belong either together in an
  expected spot (top right, or the foot of a navigation area) or *next to the
  content they affect*. Its caution: a gear icon can hide important tools too
  well, so only hide what is used rarely.
- **NN/g menu guidance and Hick's law:** fewer items in the global navigation
  make each one easier to find; don't mix navigation with commands.

So the research agreed with the owner, with one refinement: move each command
next to what it changes instead of hiding everything behind one menu.

The rail went from nine controls to four:

| Was in the rail | Now |
| --- | --- |
| Explorer, Repertoire | Unchanged: the rail is navigation. |
| Player picker | Unchanged (it chooses whose games the explorer shows). |
| Import games | Inside the player picker, with Manage players: it adds players. |
| Filters | Removed: the "+ Add filter" link in the explorer's filter row, right above the results it changes, does the same; with filters on, that row now also has Edit. |
| Sound, Dark mode, Shortcuts | One **Settings** menu at the foot of the rail (the ••• menu on phones became the same Settings menu). `?` still opens the shortcuts. |
| "Opens" tab on the rail's edge | Removed (decoration over the board). |
