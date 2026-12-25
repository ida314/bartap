# BarTap spec

BarTap is a free daily web game about the bars and restaurants of lower Manhattan, made for a group of about 10 friends. Each day has two short games, the same for everyone:

- **Today's bar:** you get the name of a real bar and one guess to find it on a map.
- **Today's zone:** you get a few city blocks and 90 seconds to name as many places inside them as you can.

The bar game is live at bartap.dylanyuma.com, and the zone game follows as an update. The project works when friends can open the site on their phones, play, and get a score.

## What changed from the PRD

| PRD | Now |
|---|---|
| SoHo and LIC up to 30th St | Chambers St up to 34th St, river to river. LIC is in Queens, so it's out. |
| Zone mode in the East Village | One shared zone a day, anywhere in the play area, made of 3 to 10 real city blocks. |
| Nothing is saved | The player's browser remembers today's result, so a refresh isn't a second try. |
| Google Maps or an open database | Open data, checked against official license and permit records. |
| AWS, no domain | GitHub Pages at bartap.dylanyuma.com. |

## Play area

The play area is everything between the Hudson and the East River, from Chambers St up to 34th St. Both edges are straight lines, so testing whether a point is inside takes simple arithmetic:

- South edge: the line through (40.7176, -74.0131) and (40.7085, -73.9985)
- North edge: the line through (40.7586, -74.0080) and (40.7431, -73.9710)

## Game 1: today's bar

### How a round goes

1. The screen shows the bar's name and a map of the whole play area.
2. The player taps the map. It zooms in on that spot and drops a pin. Tapping again moves the pin.
3. The player locks in the guess. There's only one, so the round is over.
4. The map shows the real spot, with a straight dotted line from the guess to it. The panel shows the score, how hot the guess was and how far away, as in "Cold, 860 m (2,820 ft) away." Meters and feet are both rounded to the nearest 10. Tapping the real spot searches for the bar's name and address in Google Maps, in a new tab.

Nothing about the distance shows until the guess is locked in.

### Temperature

The temperature is only for show and doesn't change the score. Once the guess is locked in, its marker and the panel take the shape and color of its temperature, and the panel names it.

| Temperature | Distance from the bar | Shape | Color |
|---|---|---|---|
| On fire | under 150 m | 12-point burst | `#DE2B1F` |
| Hot | 150 to 399 m | 8 rounded points | `#FF7A2E` |
| Warm | 400 to 799 m | 4 rounded points | `#FFC530` |
| Cold | 800 to 1,499 m | rounded square | `#4DA8FF` |
| Freezing | 1,500 m or more | circle | `#2F5BFF` |

### Score

- Distance is a straight line in meters: `dx = (lonA - lonB) * 84357`, `dy = (latA - latB) * 111132`, `d = sqrt(dx*dx + dy*dy)`.
- A guess within 40 m is a bullseye and scores 1000.
- Any other guess scores `round(1000 * exp(-d / 500))`. That is about 850 from one block away (80 m), 450 from 400 m, and 135 from 1 km.

### Neighborhood hint

"Show the neighborhood for 30% less" can be used once, any time before the guess is locked in. It names the neighborhood, shades it on the map, and multiplies that day's final score by 0.7. The link is hidden while a pin is down. Tapping the pin removes it and brings the link back.

- **Every name in the area.** The areas are the city's own, and six of the 11 that have bars combine two or three neighborhoods. The hint names all of them, as in "It's in SoHo, Little Italy or Hudson Square. Score cut by 30%."
- **Pale lavender blocks.** The blocks and piers in the area turn `#DCD2F3` until the next day. Blue, yellow and orange already stand for temperatures.
- **The full map.** Using the hint zooms the map out to the whole play area, so the shaded blocks are always in view.
- **No accidental hints.** The link appears where a button just was, so it ignores taps for its first half second. Otherwise a double tap on "Play" would use the hint too.

In a simulation on the real bar locations, players who knew the area scored a median of 464 and players who didn't scored 50. With the hint they scored 421 and 280, so it helps people who are lost and isn't worth it for people who know the area.

### Which bars come up

Any bar on the list can come up, in random order, with no repeats until all have been used. Bars that share a name with another place are skipped, because there would be more than one right answer. That leaves 636 bars, or almost 21 months. When the list is rebuilt, every bar that stays on it keeps its day. Names are shown as they are, even when they give away the neighborhood or the street. That's part of the game.

## Game 2: today's zone

### How a round goes

1. The first screen explains the rules and has a Start button. The zone stays hidden until the player taps Start, so nobody can study it first.
2. The map shows the zone and a 90-second clock starts.
3. The player types names and gets an instant answer to each one.
4. When the clock runs out, the score is the number of places named. The map then shows every place in the zone, including the ones they missed.

The start time is saved, so refreshing the page doesn't reset the clock.

### Answers

| Reply | When |
|---|---|
| In the zone | The place counts, and a dot lands where it is |
| Real place, but outside the zone | It's on the list, but not in these blocks |
| Already named | It was counted earlier |
| Be more specific | Only general words, such as "pizza" or "coffee" |
| Not on our list | Nothing matches |

- Wrong names cost nothing except time.
- Bars, restaurants, cafes, bakeries, dessert shops and fast food all count, chains included.
- One typed name scores at most one point, even if a chain has two branches in the zone.

### Matching typed names

1. Ignore capitals, accents, punctuation, a leading "the" and store numbers. Read "&" as "and".
2. Treat common pairs as equal: street and st, avenue and ave, first and 1st, delicatessen and deli. Ignore endings such as bar, cafe, restaurant, pizza, deli and lounge.
3. Accept a full name, any other name on record for the place, the initials of a name with three or more words ("pdt"), or the start of a name if it has at least 4 letters and fits no more than 6 different names.
4. If nothing matches, allow typos: none in names of up to 4 letters, one in 5 to 8 letters, two in longer names. Two swapped letters count as one typo.
5. If several places fit, pick one that is in the zone and hasn't been named yet.

A prototype of these rules, tried on 400 real names of 6 letters or more, found 399 when they were typed correctly and 364 with one random typo in each.

### How zones are made

1. Pick a random block and a random size from 3 to 10.
2. Add blocks that share a side with the ones already chosen, favoring those closest to the first block so the zone stays compact.
3. Throw the zone away if it has fewer than 20 places, has been used before, or shares more than half its blocks with a zone from the last 60 days.

This is done ahead of time for 730 days. In the prototype, the typical zone had 40 places, and most had between 22 and 88.

## Days and saved results

- Each game can be played once a day. A new day starts at midnight on the player's own device. The game counts the days since launch and looks up that day's bar and zone in a fixed list. When a list runs out, it starts again.
- The browser keeps one record in `localStorage`: today's date, the locked guess, whether the hint was used, the score, when the zone clock started, and the names found. A record from another date is thrown away, and so is one the current version can't read.
- A round still open at midnight finishes as part of the day it started.
- If the browser blocks storage, the game still works, but a refresh starts the round over.

There is no server, account, streak, history, leaderboard or share button.

## Screens

**Start.** The title, today's date and one card per game. A card shows its score once played, and tapping it again reopens the finished map. Nothing starts until the player taps. Until the zone game ships, only the bar card is shown.

**Bar game.** The bar's name in large type at the top with a close button, the map in the middle, and a white panel at the bottom with the current shape, one line of text and one action. Until the guess is locked in, a small line under the name says "Place a pin on the map where you think it is." Its space stays empty afterwards, so the map keeps its size. Like the hint link, "Done" ignores taps for its first half second, so a double tap on "Lock in guess" doesn't close the map.

**Zone game.** The clock and the count at the top, the zone in the middle, and the text box fixed just above the phone's keyboard with the latest reply next to it. Autocorrect and auto-capitals are turned off in the text box.

The layout is made for phones. On a laptop, the same column is centered, up to 560 px wide. If the map or the data fails to load, the screen says so and offers a "Try again" button.

## Look and motion

The look follows board D, "Living map + shapes", on the [design board](https://claude.ai/artifact/SZCcmMRiqWxrBUtjw2iKbi). It takes one idea from Krillion, a scene that reacts to how well you're doing, without copying its style. There is no theme.

### Keeping it uncluttered

- **One action at a time.** The panel shows the hint link or the "Lock in guess" button, never both.
- **Bright color belongs to the game.** The map stays pale. Only the temperature shapes, the main button, the taxi and the boat stand out.
- **Shapes mean something.** They are the temperature markers, not decoration.
- **Names appear as you zoom in.** The full view shows only neighborhoods.

### What moves

| When | What moves |
|---|---|
| Until the guess is locked in | One taxi drives down 2nd Ave, across Houston St and up 6th Ave, and one boat goes down the Hudson, also while a pin is down. Nothing else moves on its own. |
| The player taps the map | The map zooms in, then the pin lands. |
| The neighborhood hint is used | The map zooms out. |
| The guess is locked in | The map moves to fit the guess and the real bar, the pin turns into its temperature shape with a single ring, and the large shape in the panel changes to match. |
| The round ends | The dotted line fades in, and then the score appears. Meanwhile the taxi leaves its loop and takes the streets to the real bar, where it stays parked until the map is closed. |
| A zone answer is right | A dot lands on the place with a single ring. |
| The start screen is open | One shape slowly changes through the five temperature shapes, 5 seconds from one to the next. It never rests, so they blend into each other. |

No more than two things ever move on their own, and nothing loops over text in the full view. That's why "Gramercy" and "East Village" sit a little to the side of 2nd Ave. On a closer map, the taxi can pass over street names and under the pin. Animations stop when the tab is hidden. If the device asks for reduced motion, nothing animates and the game still works, also when the setting is changed during a visit. The one exception is zooming with a mouse wheel, which the map library always smooths over about 0.2 seconds.

### The taxi's way to the bar

- It sets off from wherever it is when the guess is locked in, without turning around, and takes the shortest way that respects one-way streets. Turn bans are left out. The search is A*, over the streets in `streets.json`.
- It drives 135 m a second on its loop and twice as fast on its way to the bar, so a typical trip of 1.8 km takes about 7 seconds. The score doesn't wait for it.
- If it starts outside the final view, that part of the trip is left out and it drives in from the edge.
- It stops on the street closest to the bar. If the streets didn't load, there is no trip.

### Type and color

- Bricolage Grotesque in weights 500 and 800. Map labels use Noto Sans.
- Text `#15171E` and `#555B6E`, links `#2347D9`, main button `#FFC530`, panels white.
- Map: water `#D6E5F0`, blocks `#E9EDF2`, streets white, parks `#C9E3C1`, blocks shaded by the hint `#DCD2F3`.
- Text has a contrast of at least 4.5 to 1, buttons are at least 44 px tall, and temperature is always given in words as well as color. With a keyboard, the arrow keys move the map under a pin fixed in the center and Enter drops it.

## Map

MapLibre GL JS draws the map from a Protomaps extract of OpenStreetMap, cut to the play area at zooms 11 to 15. The map is turned 29 degrees so the avenues run straight up. Players can drag and zoom, but not rotate, and can't leave the play area. Taps outside it do nothing.

The extract is split into 68 small files, about 1.7 MB in total when compressed, with the largest at 82 KB. They hold only land, water, parks and streets, so no bar is in them. A few bars share their name with a street, like Chambers on Chambers St. This is a one-time step in the data build. Phones download only the few files they need, and any host can serve them.

### What the map shows

The map names only neighborhoods, avenues and streets. Parks are green but have no names, and there are no landmarks or subway stations.

| Zoom | Names shown |
|---|---|
| Whole area (about 12.2) | Neighborhoods |
| 13.5 and up. The first tap goes to 14.5, about 17 blocks top to bottom. | Avenues and main cross streets |
| 15 and up | All streets |

No place that serves food or drink is shown. The data build removes the basemap's own place names from the map files.

## Data

The list is built once, before launch, by a Python script run with `uv`. The site never refreshes it.

### Sources

| Source | Used for |
|---|---|
| [OpenStreetMap](https://www.openstreetmap.org/copyright), through Overpass | Bars, pubs, nightclubs, beer gardens, restaurants, fast food, cafes and ice cream shops, and the streets for the taxi |
| [Overture Maps places](https://docs.overturemaps.org/guides/places/) | Places OpenStreetMap is missing |
| [NYC restaurant inspections](https://data.cityofnewyork.us/d/43nn-pn8j) | Proof of an active food permit |
| [NY State active liquor licenses](https://data.ny.gov/d/9s3h-dpkz) | Proof of an active liquor license |
| [2020 census blocks](https://data.cityofnewyork.us/d/wmsu-5muw) | City blocks for the zones |
| [2020 neighborhood areas](https://data.cityofnewyork.us/d/9nt8-h7nd) | The neighborhood hint |
| [Protomaps](https://docs.protomaps.com/guide/getting-started) | The map itself |

Google's data is not used. Its [terms](https://developers.google.com/maps/documentation/places/web-service/policies) don't allow saving place names or showing its places on another company's map. The link at the end of the bar game is a plain search link made from the bar's name and the address on its license or permit, so it holds nothing from Google.

### How a place gets on the list

1. **Compare names.** Two records are the same place if they are within 90 m, or within 200 m at the same official address, and, after cleaning, their names are equal, one contains the other as whole words (4 letters or more), or they are at least 78% similar. Within 45 m, sharing a distinctive first word of 6 letters or more is also enough. Common words, such as "pizza" or "Tribeca", don't count if both names end in them or if a name has nothing else. Two places that each have a permit or license of their own are only the same if their names are equal.
2. **Require a record.** An OpenStreetMap or Overture place must match an active liquor license or food permit. A permit only counts once the city has inspected the place, because the same list also has everyone who has applied for one. Anything Overture marks as permanently closed is dropped, and so is any Overture place with a confidence below 0.5 and any name that belongs to a company, such as "Reba Realty Corp".
3. **Add what's missing.** A food permit that matches nothing else becomes its own place, unless the name looks like a company, caterer, school or staff cafeteria, or it's for a stand inside Madison Square Garden or the Javits Center. One permit or license can name several places, such as "2A / Berlin / Old Flings", and each of them counts.
4. **Skip licenses that aren't places to eat or drink,** such as grocery and liquor stores, wholesalers, temporary permits and boats. Breweries and extra bars inside a larger place do count.
5. **Merge duplicates** within 60 m and keep every current name, so any of them works in the zone game. If one of them is a bar, its name is the one shown.
6. **Mark the bars.** A place is a bar if OpenStreetMap says bar, pub, nightclub or beer garden. It is also a bar if Overture calls it a drinking venue with at least 0.9 confidence and it has a liquor license. Hookah and juice bars don't count, whichever source lists them.

A small `overrides.json` file corrects the places the rules get wrong, for example one bar listed under two names (Vazacs Horseshoe Bar and 7B Bar) or an office with a cafeteria. It is optional, and nobody has to review the full list.

The list has 4,878 places, including 666 bars. Of those bars, 636 have a name no other place shares.

### Checks the build must pass

- At least 4,500 places and 500 usable bars, every one inside the play area and backed by a license or permit.
- Every usable bar has an address.
- Every usable bar in exactly one neighborhood area.
- At least 1,500 streets, and every corner can be reached from every other one.
- 730 zones, each with 3 to 10 connected blocks and at least 20 places, and none repeated.

If a check fails, the script stops and keeps the old files.

## Code

Vite, React, TypeScript and Tailwind. The rules are plain functions with unit tests, separate from the screens.

```
data/
  build.py            downloads, checks and writes everything in public/
  overrides.json      hand corrections
public/
  data/               bars, neighborhoods and streets
                      places, blocks and zones, loaded only by the zone game
  map/v1/             the map files and the label font
src/
  game/               score, temperature, day, storage, matching
  map/                map style, labels, markers, the line to the bar, taxi and boat
  screens/            start, bar game, zone game
checks/               one browser check per feature in FEATURES.md
.github/workflows/
  deploy.yml          tests, builds and deploys
```

## Hosting

The site is live at [bartap.dylanyuma.com](https://bartap.dylanyuma.com) on GitHub Pages, which is free and handles the map files without trouble. It is also the only platform this computer is already signed in to, so Claude can deploy and update the site without extra setup. Ten players at once is far below its limits.

- **Repository.** `ida314/bartap` is public, because GitHub's free plan only hosts sites from public repositories.
- **Deploys.** Every push to `main` runs all the checks, builds the site and publishes it with GitHub Actions, which takes about a minute and a half. If a check fails, the site stays as it was.
- **Address.** A CNAME record in Cloudflare points `bartap` to `ida314.github.io`, with the proxy off ("DNS only") so GitHub can verify it. HTTPS is enforced, and `ida314.github.io/bartap` redirects to the custom address. The site uses relative paths, so it works at both.
- **Certificate.** The blog at dylanyuma.com tells browsers to require HTTPS on every subdomain. If GitHub's certificate ever lapsed, the game wouldn't open for anyone who has visited the blog.

## Build order

`FEATURES.md` splits this spec into small features, each with one check that passes or fails. They are built one at a time, starting with one complete journey instead of one complete layer:

1. Play today's bar from start to saved score, with a starter list of 14 bars.
2. Finish the bar game: the full bar list, the hint, motion and the rest.
3. Launch the bar game on GitHub Pages and the custom domain.
4. Zone game, released as an update.

The bar game went live on December 23, 2026, before step 2 was finished. `npm run features` shows what is built.

## Done when

**Bar game**

- A friend on an iPhone and a friend on an Android phone can each open the link, play a round and get a score.
- Two phones on the same date show the same bar, and changing a phone's date to tomorrow shows a new one.
- Refreshing before the guess is locked in keeps a hint that was used. Refreshing afterwards shows the result.
- The scoring tests pass: 0 m gives 1000, 80 m gives 852, 400 m gives 449 and 1 km gives 135. With the hint, 1000 becomes 700.
- No bar or restaurant name can be read on the map at any zoom.
- With nobody touching the map, only the taxi and the boat move.

**Zone game**

- "mcsorelys", "katzs deli" and "pdt" find the right places, and "pizza" asks for something more specific.
- Each reply appears as soon as the player presses Enter.
- The clock keeps running through a refresh and stops at 90 seconds.

## Known limits

- **Answers can be looked up.** The daily lists sit in a public repository and in the browser, so a determined friend can find them.
- **A private window gives a second try,** and so does clearing the browser's data.
- **Days change at different times** for friends in different time zones.
- **The list ages.** It's a snapshot, so places that close after the build stay in the game.
- **Some places are missing or outdated even on day one.** Records can lag behind a closing, and a few real bars, such as the Up On 20 rooftop, are only licensed under their hotel's name.

## Choices made for you

You didn't decide these yourself, so change any you disagree with.

- The hint costs 30%.
- Bars that share a name with another place never come up.
- A bullseye is 40 m or closer, and it scores the full 1000.
- Wrong names in the zone game cost nothing, and missed places are shown at the end.
- Every zone has at least 20 places and stays hidden until the clock starts.
- The first tap zooms the map in, and the map is turned so the avenues run straight up.
- There is no sound.
- The site is built with React and TypeScript.

## Credits and licenses

The map shows "© OpenStreetMap" in a corner, and the start screen links to a credits page that lists every source above. The place list includes OpenStreetMap data, so the repository publishes it under the same license, the ODbL. Both fonts are free to use under the SIL Open Font License.
