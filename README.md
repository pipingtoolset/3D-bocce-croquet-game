# Sportifacts 3D: backyard bocce and croquet

Two full lawn games in 3D, built for a phone held in one hand and passed between up to four players.
Live at https://3d-bocce-croquet-game.netlify.app/

Created by **Matthew Norris**. Contributors: **Coop Da Scoop**, **MegaWattMatt**.

## The games

| | Bocce | Croquet |
|---|---|---|
| Players | 1 v 1, or 2 v 2 (two balls each, four a team) | 1 to 4: Blue, Red, Black, Yellow |
| Field | 50 ft by 12 ft court with boards | 50 ft by 25 ft graded lawn, nine wickets, two stakes |
| Turns | The team that is not closest (OUT) throws until it gets inside or runs out | One stroke; a wicket or the turning stake adds one, a roquet adds two |
| Win | First to 11 | First to hit the finishing stake after all 14 wicket points |

Controls: pull down on the 3D view for power, slide sideways to aim, let go. Distances show in feet and inches, speeds in mph.
The scoreboard, key moments and how-to sit behind the menu button so the view stays clear.

## Layout

| Path | What |
|---|---|
| `index.html`, `app.css`, `app.js` | Page, styles, set-up screen and on-court HUD |
| `lib/stage.js`, `lib/figure.js` | three.js stage and the player figure |
| `lib/units.js` | Metres and m/s inside, ft/in and mph on screen |
| `sims/common/world.js` | Deterministic ball physics: flight, roll, slope, collisions, wickets, stakes, boards |
| `sims/bocce/` | `rules.js` (in/out turn engine, scoring), `court.js`, `game.js` (3D) |
| `sims/croquet/` | `rules.js` (strokes, roquet, deadness), `course.js` (graded lawn, wicket order), `game.js` (3D) |
| `test/` | Unit tests for units, both rule engines and the physics |

## Commands

```powershell
cd C:\dev\projects\sportifacts
npm ci
npm run check        # lint, typecheck, tests, production build into dist\
```

Local preview: serve the folder with any static server (for example `python -m http.server 8765`) and open http://localhost:8765/.

## Release

Pushing to `main` on `pipingtoolset/3d-bocce-croquet-game` runs CI and then the Deploy workflow, which publishes `dist` to the Netlify
project `3d-bocce-croquet-game`. The workflow needs two repository secrets, `NETLIFY_AUTH_TOKEN` and `NETLIFY_SITE_ID`; without them it skips the
deploy step with a notice. By hand:

```powershell
cd C:\dev\projects\sportifacts; npm run build; netlify deploy --prod --dir dist --no-build
```

## Third-party

three.js (MIT), copyright three.js authors: `lib/vendor/THREE-LICENSE.txt`. Archivo typeface (SIL Open Font License 1.1).
