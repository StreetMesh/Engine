# StreetMesh Engine: notes for Claude

Read `README.md` first for what the Engine does and how to run it. The plan it belongs to, the Experience editor, is
kept current at https://claude.ai/artifact/4XxWrJh98gVGu5abDk5pgb: phases, status, decisions and open questions.

## What this is

The Engine plays StreetMesh Experiences in a browser or a headset, on plain three.js. It is public (MIT) and on npm as
`@streetmesh/engine`. StreetMesh Studio (github.com/StreetMesh/Studio, private) makes the assets and Sites it shows,
and its Experience editor will run the Engine inside Studio's own pages. Much of `src/` was ported from Studio's
`web/resources/js`, keeping its tuning.

## Hard rules

1. **No UI.** The Engine draws no hints, tooltips, key badges, notices, menus, panels or on-screen buttons, and neither
   does its dev page. Those are each Experience's to add.
2. **Everything a visitor can do is switched on or off by the Experience as it runs**, through
   `engine.visitor.allow({...})`. A new ability gets a switch, and switching it off stops what it was doing at once.
3. **No debugging in `src/`.** Query-string options and `window.engine` live only in `dev/main.ts`, which never
   ships. `tests/no-debug-in-engine.test.ts` enforces it.
4. **Nothing is fetched from another site.** A venue plays an Experience from its own files; the controller and hand
   models ship in `assets/`. `tests/own-files.test.ts` enforces it.
5. **It looks as Studio does.** `src/legacy-look.ts` keeps the look Studio was signed off with (colors as written,
   lights at r147's strength, soft shadow edges, sharp lenses). Don't retune the look or the values ported from
   Studio (`atmosphere.ts`, the light numbers, the palette) without Aaron's agreement; show renders when proposing.
6. **Plain three.js.** Meta's Immersive Web SDK and PlayCanvas were weighed and turned down in November 2026. Don't
   reopen it.
7. **The file formats live here**, in `contracts/`, with `examples/` as their worked examples. Studio writes files
   that follow them, so a change to a format is a change in both repositories.
8. **American spelling** in everything: code names, comments, docs, tests, commit and PR text.
9. **Never run a production build to test.** `npm run dev`, `npm test` and `npm run check` are for testing;
   `npm run package` is only for publishing.

## Working with Aaron

- He judges by outcome: show a render or the running dev page, not code. Open a scene with
  `?from=x,y,z&at=x,y,z` to put the camera somewhere for a screenshot.
- Make technical calls yourself and say what you chose. Ask about look and feel, scope and anything that publishes
  (npm, releases) or spends money.
- Commit or push only when he asks. A published npm version can't be reused, and his npm account needs a one-time
  code, so he runs `npm publish` himself.
- Before raising "should we use X instead", search past sessions for whether it's already decided.

## How work is organized

- One branch, one Supacode worktree, one pull request. Make the worktree with Supacode
  (`supacode repo worktree-new --branch <name> --base origin/main --fetch`), which runs `bin/supacode-setup`:
  dependencies, and the examples' pinned files cloned from the primary checkout. Delete it through Supacode once its
  PR has merged. Don't make worktrees with plain `git worktree add`, and don't switch branches in the primary checkout.
- The dev server always listens on `127.0.0.1:5199`, so only one worktree's can run at a time. `npm run quest` opens
  the dev page on a Quest plugged in by USB.
- A pull request's body says what it does, what was checked and what wasn't. Give Aaron its link with `/changes` on
  the end.

## Commands

```sh
npm run dev                                   # the dev page, http://localhost:5199/dev/
npm test                                      # vitest
npm run check                                 # types
npm run quest -- hour=20 weather=snow         # the dev page on a Quest, with any of its options
npm run smoke:headset                         # enters an emulated headset and teleports
node scripts/collect-assets.mjs <Studio's storage/app/public/assets> examples/old-town-mall
```
