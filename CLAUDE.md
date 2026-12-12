# Sportifacts 3D: project instructions

## What it is
- 3D bocce and nine-wicket croquet, played mostly on iPhones by friends who are in different places, each on their own phone.
- Sharing one phone is a side option only. Never present it as the main way to play.
- **Live:** https://3d-bocce-croquet-game.netlify.app/
- **Repo:** public, `pipingtoolset/3d-bocce-croquet-game`, branch `main`
- **Local:** `C:\dev\projects\sportifacts`
- **Netlify:** site `3d-bocce-croquet-game` (ID `3802d4df-eff0-48ad-9bda-37b8bc19fbd2`) on the Flexible Piping Solutions team. `sportifacts.netlify.app` is dead.

## Release rules
- **A push to `main` is a production release.** GitHub's Deploy workflow publishes it. Always publish a preview first and ask Matthew before pushing.
- Preview from the repo folder:
  ```powershell
  cd C:\dev\projects\sportifacts; npm run check; netlify deploy --dir dist --no-build --functions netlify/functions --site 3802d4df-eff0-48ad-9bda-37b8bc19fbd2
  ```
- Commits are authored as MegaWattMatt with the GitHub no-reply address; the repo's git config already does this. Never put a personal email in the public history.
- End every commit with the Co-Authored-By line.
- Credits everywhere (app, README, package.json): created by Matthew Norris; contributors Coop Da Scoop and MegaWattMatt.

## Build and test
- `npm run check` runs lint, typecheck, the Node tests and the esbuild build into `dist`. It must pass before any deploy.
- Local preview with online rooms working: the `sportifacts-netlify-dev` entry in `C:\dev\.claude\launch.json` (port 8888).
- To test two phones on one computer, open `http://127.0.0.1:8888` in a second tab. Both tabs share saved settings, so give each player a different name.
- The preview pane runs animation at about 2 fps. Scripted tests fast-forward instead:
  - `window.__game.tick(seconds)`
  - `window.__game.throw(power, aim, loft)` for bocce, `window.__game.stroke(power, aim)` for croquet
  - `window.__stage` exposes the renderer, for draw-call counts.
- Headless tests can't judge feel. Real-finger testing on iPhones is Matthew's and Cooper's.

## Game rules as built
- **Units:** feet and inches, mph. Never metric on screen.
- **Bocce:**
  - 1 v 1 or 2 v 2 (two balls each), in-ball / out-ball turn order, first to 11.
  - The frame winner throws the pallino from the other end.
  - Loft builds while the finger holds the power steady after setting it.
  - A ball that clears the boards is out of play.
- **Croquet:**
  - Nine wickets on a graded lawn, Blue, Red, Black and Yellow, up to 4 players.
  - Aim and power are separate steps.
  - Rules: a wicket or the turning stake gives a bonus stroke; a roquet gives a croquet stroke plus a continuation stroke; you can't roquet the same ball twice until you run your next wicket.

## Online play
- A room has a 5-character code and an invite link (`?join=CODE`) and lasts 24 hours. It lives in `netlify/functions/room.mjs` with storage in Netlify Blobs; the browser side is `lib/net.js`.
- Each move travels as aim, power and loft plus a snapshot of the result. The other phones replay it, then take that snapshot as the truth. Keep the physics deterministic, and add any new move field to the checks in `room.mjs`.
- `room.mjs` must import `webcrypto` from `node:crypto`, and CI must use netlify-cli@26, the same version as the laptop.

## Players and art
- Players: Polo, Shades, Cap, Brad, JBock and Haus. Their looks are defined in `lib/figure.js` (`LOOKS`), with heights and builds checked by `test/players.test.js`.
  - Brad is 3 in shorter, pudgy, with a backwards navy cap.
  - JBock is 1 in shorter and lean.
  - Haus is full height and broad.
- **Card art is Matthew's stylized 3D character art only:**
  - never photo crops;
  - never renders of the in-game figure.
- He makes the art in Gemini and drops it in `C:\dev\demo-capture`. Images pasted in chat don't reach the disk, so always ask for the folder.
- Use the `player-card-art` skill. The prompts are in `docs/player-art-prompts.md`.
- When the art changes a player's outfit, change their in-game figure to match.

## Scenes and phone cost
- **Bocce:** shell courts at golden hour, string lights, pergola, live scoreboard (`sims/bocce/scene.js`).
- **Croquet:** Coop's backyard (`sims/croquet/scene.js`).
- Build scenery with the shared kit in `lib/scenery.js`. Its merged meshes keep each new yard to about 22 meshes on top of the players, who are most of the cost.
- Keep the camera out of fences, houses, posts and trees: `CAMERA_BOX` and `CANOPY` in the croquet scene, `POST_X` in the bocce scene.

## Not verified yet
- Hold-to-loft under a real finger.
- Four-phone 2 v 2 on the live server.
- The link-preview card in Messages.
