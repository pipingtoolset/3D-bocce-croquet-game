# Sportifacts 3D: backyard bocce and croquet

Bocce and nine-wicket croquet in 3D, played against friends who are somewhere else. Everyone uses their own phone:
one person starts a room, texts the link, and each player takes their turns from wherever they are.
Sharing one phone in the same place is still there as an option, but it is not the main mode.
Live at https://3d-bocce-croquet-game.netlify.app/

Created by **Matthew Norris**. Contributors: **Coop Da Scoop**, **MegaWattMatt**.

## The games

| | Bocce | Croquet |
|---|---|---|
| Players | 1 v 1 (two phones) or 2 v 2 (four phones, two balls each) | 2 to 4 online: Blue, Red, Black, Yellow (1 to 4 on a shared phone) |
| Field | 50 ft by 12 ft court with boards | 50 ft by 25 ft graded lawn, nine wickets, two stakes |
| Turns | The team that is not closest (OUT) throws until it gets inside or runs out | One stroke; a wicket or the turning stake adds one, a roquet adds two |
| Win | First to 11 | First to hit the finishing stake after all 14 wicket points |

Controls. Bocce: pull down on the 3D view for power, slide sideways to aim, let go. Croquet: aim first (drag left or right; the next
wicket starts centred), then tap Set power, pull down and let go. A compass and a numbered map show where the next wicket is.
Distances show in feet and inches, speeds in mph. The scoreboard, key moments and how-to sit behind the menu button.

## How playing apart works

- A room is a five-character code kept by one Netlify Function (`/api/room`) in Netlify Blobs for 24 hours. No accounts.
- Each stroke or throw travels as its aim, its power and the lie it left. The other phones replay it, then take the sender's lie as the
  truth, so small differences between phones cannot build up.
- Closing the page and coming back on the same phone walks straight back into the match.

## Layout

| Path | What |
|---|---|
| `index.html`, `app.css`, `app.js` | Page, styles, home screen, room lobby and on-court HUD |
| `netlify/functions/room.mjs`, `lib/net.js` | The room server and its browser client |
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

Local preview with rooms working: `netlify dev --port 8888 --dir .` and open http://localhost:8888/ (use http://127.0.0.1:8888/ in a second tab to act as a second phone).

## Release

Pushing to `main` on `pipingtoolset/3d-bocce-croquet-game` runs CI and then the Deploy workflow, which publishes `dist` to the Netlify
project `3d-bocce-croquet-game`. The workflow needs two repository secrets, `NETLIFY_AUTH_TOKEN` and `NETLIFY_SITE_ID`; without them it skips the
deploy step with a notice. By hand:

```powershell
cd C:\dev\projects\sportifacts; npm run build; netlify deploy --prod --dir dist --no-build --functions netlify/functions
```

## Third-party

three.js (MIT), copyright three.js authors: `lib/vendor/THREE-LICENSE.txt`. Archivo typeface (SIL Open Font License 1.1).
