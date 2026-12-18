# The Portalwright's Almanac

A storybook typing adventure for families. Wake a brass typewriter, step through five portals and bring a lost word home.

The full design plan lives in [`RESEARCH_AND_PLAN.md`](./RESEARCH_AND_PLAN.md).

## Play in a browser

[Play The Portalwright’s Almanac](https://almanac.justindoyle.io/) or use the [original play link](https://justinleedoyle.github.io/Typing-game/). Start as a guest with **Begin**. **How to play** includes a lamp you can practice on without changing your journey.

A keyboard types one letter at a time. On phones and tablets, the game includes its own keyboard, the current line, available words and timing cues. The keys make room for the art during story passages. Use Continue to advance or Read again to return to the start of a line. The keyboard returns for typing. In the Almanac, at Runa’s desk and on the keepsake shelf, Show keys opens the typing shortcuts. Use **Esc** to release a word, pause or go back. **Save & return** checks the save before you leave.

### Keep a journey

Guest progress is local to the site, browser and device used to play. The two play links have separate guest storage.

- To move a guest journey, open **Move a journey** on the title page, select **Save a journey file** and check the download. At the destination, use **Choose a journey file**, review both journeys and choose **Import this journey**. Keep the original until you have resumed the copy.
- To save across devices, choose **Cloud saves** and **Sign in with Google**. Sign in with the same account on either play link. When an account has no progress, the game can copy a guest journey after showing its details and asking first. The original stays in the browser. Sign out on this device to return to it.
- An existing account journey stays separate. Keep each copy if the game reports a conflict. Cloud availability and device storage are checked independently.

## Develop

Use Node 24 on Mac (minimum 22.12), Phaser 3, TypeScript and Vite.

```sh
npm ci
npm run dev
npm test
npm run typecheck
npm run build
npm run preview
```

The standard development address is `http://localhost:5173/Typing-game/`. Optional `?dev` shortcuts are limited to local review and use a temporary journey. Audio is instrumental with environmental cues and readable dialogue. Spoken narration remains a later pass.

## Publish the browser game

Use a tested, committed revision for both builds. Compare each live `build-info.json` with that revision and open a new guest session before announcing a release. Asset names are content-hashed.

1. GitHub Pages serves `/Typing-game/` with the default base in `vite.config.ts`. The Deploy to GitHub Pages workflow runs on main or by explicit dispatch from a tested ref. It builds `dist/` and publishes to the **gh-pages** branch at its root. Keep Pages configured to serve that branch.
2. For the dedicated address, run `npm run build:site` from a clean revision. This produces a separate `web-dist/` at the root base. Review `wrangler deploy --config wrangler.jsonc --dry-run` with the existing Cloudflare publisher, then deploy using the same command without `--dry-run`. Keep the game separate from the personal site. The personal site links to it at [the Hearth](https://justindoyle.io/hearth/typing-game).
3. Check both paths in a browser. Load artwork, music, the guide, both types of key input, the save menu and Google’s handoff. Verify a saved guest journey opens on each host. For rollback use the previous Worker version and the previously tested Pages ref.

### Optional cloud saves

Supabase stores account journeys in `player_saves`. The migration under `supabase/migrations/` documents the schema, ownership policies and server-maintained revision. Only the public client configuration belongs in the game. Keep provider credentials in their dashboard.

The Google client returns to Supabase. Supabase then returns to the exact play address. Preserve the existing Site URL and local development return. Production returns are limited in the application to these two entry points.

- https://almanac.justindoyle.io/
- https://justinleedoyle.github.io/Typing-game/

## Project structure

```
src/
  main.ts                       Phaser game bootstrap
  config.ts                     Supabase URL + publishable key (both public)
  audio/                        Web Audio SFX
  game/                         Save state, typing input, palette, lore
    saveState.ts                  Local + cloud + composite save backends
    supabaseClient.ts             Supabase client + auth helpers
    typingInput.ts                First-letter-lock typing controller
    wordTarget.ts                 Typeable word UI primitive
    palette.ts                    Storybook color tokens
    relics.ts                     Per-realm souvenir registry
    realmLore.ts                  Per-realm Almanac prose
  scenes/
    TitleScene.ts                 Title screen + save-loading
    PortalChamberScene.ts         Hub: typewriter, portals, satchel, auth
    WinterMountainScene.ts        First realm: wolves, CYOA, ending
    AlmanacScene.ts               Two-page book view of cleared realms
supabase/
  migrations/                   Account-save schema and access rules
.github/workflows/
  deploy.yml                    Build + deploy to GitHub Pages on push to main
```


## Desktop builds (internal review)

Use Node 24 (minimum 22.12). `npm ci` installs the pinned tooling. The web build remains `npm run build`.

- `npm run desktop:start` builds and opens the offline desktop edition. Electron 45 downloads its runtime through the explicit `desktop:runtime` step.
- `npm run desktop:pack -- --mac --arm64` creates the unsigned local Mac review app.

Desktop is an offline guest edition. It bundles its artwork, four Source Serif 4 font faces and their OFL license; it does not open Google sign-in or make network requests. Browser/cloud data remains separate. Steam services remain separate from the desktop wrapper.

To move browser progress, return to the title and choose **Move a journey · T**, then **Save a journey file · E**. Check that your browser downloaded the JSON file. In the desktop game, choose **Move a journey · T → Choose a journey file · I**, review both journeys, and explicitly choose **Import this journey · I**. Cancelling does not replace progress. Existing desktop data is archived before replacement; the source file and browser journey stay unchanged. Only playable journey exports are accepted; raw recovery files, newer formats, damaged files and unresolved save choices are refused. Native desktop export also lets you save a portable copy of the current journey. Offline guest import never writes an account or cloud save.

The Mac review app stores journeys under its Application Support folder, outside the install directory. The game reuses save validation, backups, conflicting-journey choices and unreadable-data recovery. Main-process writes flush a temporary file before atomic replacement. Normal close freezes gameplay and drains the current autosave; forced termination restores acknowledged progress, not every unflushed keystroke. Power-loss recovery and physical keyboard layouts still need device testing.

The renderer has no Node access, uses a local custom protocol, rejects external navigation/network requests and exposes only scoped save operations. F11 toggles fullscreen; the native application menu is removed so Alt remains available to gameplay. Non-US AltGr/dead-key/IME behavior remains unverified. Packages are unsigned internal builds; no Steam submission, code signing or deployment is performed by these commands.
