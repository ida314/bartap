# Features

This is `SPEC.md` split into small pieces. Each feature has one check that either passes or fails.

```bash
npm run features                 # run every check and list each feature as PASS, FAIL or not built
npm run features -- checks/06    # run the check for one feature
```

A feature is built when `checks/` has a file that starts with its number, and done when that file passes. The report reads this list, so there is no status to update.

Work on one feature at a time, in the order below. Write its check first, watch it fail, then build until it passes. A feature that's added later gets the next free number, so the numbers don't always go up.

## Journey 1: play today's bar

A friend opens the site, looks for today's bar on the map, gets a score, and still sees it after a refresh. Feature 1 checks the whole trip in one go. Features 2 to 9 are its parts.

| # | Feature | Passes when |
|---|---|---|
| 1 | Whole journey | One run goes from opening the site, through one guess, to a score that is still there after a refresh. |
| 2 | Bar of the day | Phones in different time zones show the same bar on the same date, and 14 days in a row give 14 different bars. |
| 3 | Start screen | It shows the date and one card, and loads nothing from the game until the card is tapped. |
| 4 | Map | Known parks are green and the Hudson is blue exactly where they should be, neighborhood names show, and every file loads. |
| 5 | No answers in the map | The map files hold only land, water, parks and streets, and no bar's name appears in them, except as the name of a street. |
| 6 | Pin | The first tap zooms in and drops a pin on the tapped spot, another tap moves it, and tapping the pin removes it. |
| 7 | Hot or cold | A guess at each of five known distances shows its temperature in words, shape and color, and nothing gives it away before the guess is locked in. |
| 8 | Final score | Locking in the guess ends the round, the score matches the formula, the distance is in meters and feet, and the real spot appears in the right place and opens a Google Maps search for the bar. |
| 9 | Saved result | A refresh keeps the guess and its score, and the next day starts fresh. |

## Finish the bar game

| # | Feature | Passes when |
|---|---|---|
| 10 | Full bar list | The data build gives at least 500 bars, each inside the play area, backed by a license or permit, and with a name no other place shares. The full list has at least 4,500 places, with no companies or offices and nothing listed twice. |
| 11 | Neighborhood hint | It names and shades the right neighborhood, works once, and cuts the final score by 30%. |
| 32 | Line to the bar | A straight dotted line runs from the guess to the real spot once the guess is locked in, stays with them when the map moves, and never shows before. |
| 33 | How to play | One small line under the bar's name says how to play until the guess is locked in, also on a 360 px phone, and the map keeps its size throughout. |
| 12 | Landmarks and subway stations | Washington Square Park and the W 4 St station show after the first tap, and neither shows in the full view. |
| 13 | Landmarks keep the secret | No label contains the name of a bar within 150 m, and the Stonewall station reads "Christopher St". |
| 14 | Motion | On the start screen, one shape slowly changes. In the game, only the taxi and the boat move on their own, the guess plays one ring, and the taxi drives to the bar at the end. |
| 15 | Reduced motion | With reduced motion turned on, nothing animates and the whole journey still passes. |
| 16 | Keyboard | The whole journey passes using only the keyboard. |
| 17 | Screen sizes | At 360, 390 and 430 px wide and on a laptop, nothing is cut off and every button is at least 44 px tall. |
| 18 | Loading problems | If the map or the bar list can't load, the screen says so, and "Try again" recovers. |
| 19 | Blocked storage | A whole round can be played when the browser blocks storage. |
| 20 | Credits | The map shows "© OpenStreetMap", and a credits page lists every source in the spec. |

## Launch

| # | Feature | Passes when |
|---|---|---|
| 21 | Automatic deploys | A push to `main` runs every check and then updates the site, and a failing check stops the update. |
| 22 | Web address | Checked by hand: `https://bartap.dylanyuma.com` opens the game with a valid certificate. |
| 23 | Real phones | Checked by hand: a friend on an iPhone and a friend on an Android phone each finish a round and see the dotted line to the bar. |

## Journey 2: play today's zone

| # | Feature | Passes when |
|---|---|---|
| 24 | Whole journey | One run goes from Start, through three named places and the end of the clock, to a score that is still there after a refresh. |
| 25 | Zone list | There are 730 zones, each with 3 to 10 connected blocks and at least 20 places, and none repeats. |
| 26 | Start button | The zone can't be seen until Start is tapped. |
| 27 | Clock | It counts down from 90 seconds, keeps running through a refresh, and stops the typing at zero. |
| 28 | Name matching | "mcsorelys", "katzs deli" and "pdt" find the right places, "pizza" finds none, and at least 395 of 400 real names match. |
| 29 | Instant replies | An example of each of the five replies appears within a tenth of a second. |
| 30 | Zone result | The score equals the number of places named, and the map shows the ones that were missed. |
| 31 | Zone card | The start screen has a second card that shows the zone's score once it's played. |
