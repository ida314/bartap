# BarTap

A daily web game about the bars of lower Manhattan. Players get one guess to find a bar on a map, then name as many places as they can in one small zone. The bar game is live at https://bartap.dylanyuma.com, and the zone game follows later. It's a static site with no server.

`SPEC.md` decides how the game works: rules, numbers, colors, folder layout, data and hosting. Read the section you're working on before writing code. If the code needs to differ from the spec, ask first, then change both in the same commit.

`FEATURES.md` splits the spec into small features, each with one check that passes or fails. Work on one at a time, in order.

## Commands

```bash
npm install                                      # once after cloning (Node 22.12 or newer)
npx playwright install chromium-headless-shell   # once, the browser for the feature checks

npm run dev                      # run the site locally
npm test                         # run every unit test once
npm test -- score                # run only test files with "score" in the name
npm run features                 # build the site, then check every feature in a browser
npm run features -- checks/06    # check only feature 6
npm run lint                     # check code style with oxlint
npm run typecheck                # check types
npm run build                    # check types, then build the site into dist/
npm run check                    # lint, unit tests, build and every feature check
uv run data/build.py places      # rebuild the lists in public/data, for example after a change to overrides.json
uv run data/build.py streets     # rebuild only the streets the taxi drives on
uv run data/build.py             # rebuild the lists, then download the map again into public/map
```

`npm run check` must pass before every commit.

## Rules

**Write the check first.** Before building a feature, add `checks/<number>-<name>.spec.ts` and watch it fail. The feature is done when the check passes. Check what a player would see, and work out expected values from the spec instead of calling the code being checked.

**Keep game rules apart from the screens.** Functions in `src/game/` don't touch React, the browser, the network or the current time. Pass those values in. Each file has its test next to it, like `score.ts` and `score.test.ts`, and the expected numbers come from the spec.

**Never give the answer away.** The map must not show the name of any bar or restaurant, and nothing about the distance shows until the guess is locked in.

**Keep the screen calm.** At most two things move on their own, and there's one action on screen at a time. Nothing animates if the device asks for reduced motion, except the map library's own smoothing of mouse-wheel zoom.

**Don't edit generated files.** `data/build.py` writes everything in `public/data/` and `public/map/`. Put corrections in `data/overrides.json` and run the script again.

**Use only the data sources in the spec.** Don't save or show Google Maps data, because its terms don't allow it. The search link at the end of the bar game is fine, because it holds only our own data.

**Tests never use the network.** Use small sample files instead.

**A push goes live.** Every push to `main` runs all the checks on GitHub and then updates the site, which takes about a minute and a half. Push only when asked.

**This repository is public.** Don't commit keys, email addresses or anything personal.

**Stay inside the spec.** Don't add a server, accounts, analytics, streaks, leaderboards, sharing or sound unless asked.
