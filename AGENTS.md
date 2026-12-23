# BarTap

A daily web game about the bars of lower Manhattan. Players find one bar on a map, then name as many places as they can in one small zone. It's a static site with no server.

`SPEC.md` decides how the game works: rules, numbers, colors, folder layout, data and hosting. Read the section you're working on before writing code. If the code needs to differ from the spec, ask first, then change both in the same commit.

## Commands

```bash
npm install          # once after cloning (Node 22.12 or newer)
npm run dev          # run the site locally
npm test             # run every test once
npm test -- score    # run only test files with "score" in the name
npm run lint         # check code style with oxlint
npm run typecheck    # check types
npm run build        # check types, then build the site into dist/
npm run check        # lint, test and build
```

`npm run check` must pass before every commit.

## Rules

**Keep game rules apart from the screens.** Functions in `src/game/` don't touch React, the browser, the network or the current time. Pass those values in. Each file has its test next to it, like `score.ts` and `score.test.ts`, and the expected numbers come from the spec.

**Never give the answer away.** The map must not show the name of any bar or restaurant, and the distance stays hidden until the round ends.

**Keep the screen calm.** At most two things move on their own, and there's one action on screen at a time. Nothing animates if the device asks for reduced motion.

**Don't edit generated files.** `data/build.py` writes everything in `public/data/` and `public/map/`. Put corrections in `data/overrides.json` and run the script again.

**Use only the data sources in the spec.** Don't save or show Google Maps data, because its terms don't allow it.

**Tests never use the network.** Use small sample files instead.

**This repository is public.** Don't commit keys, email addresses or anything personal.

**Stay inside the spec.** Don't add a server, accounts, analytics, streaks, leaderboards, sharing or sound unless asked.
