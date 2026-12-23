*::: [🗑️💧](https://garbo.succus.games) PROUDLY PRESENTS :::*

# The Royal Game of Ur

A game for [Probability](https://probability.nz), 2600 years in the making!

![Screenshot of the Royal Game of Ur](./screenshot.png)

RELEASED UNDER [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.en)

* [NEFTALY HERNANDEZ](https://neftaly.com): ART, DEV
* [JOE RICKWOOD](https://joerickwood.github.io/): DEV
* [MISHA TSYATSKO](https://misha_tsyatsko.artstation.com/): ART

## How to play

The plugin defaults to a short game against the bot with three gems per player.
Choose **Long (7 gems)** before starting for the traditional seven-gem game.
The first player to move all their gems along the track and off the board wins.

[![Tom Scott vs Irving Finkel: The Royal Game of Ur](https://img.youtube.com/vi/WZskjLq040I/maxresdefault.jpg)Tom Scott vs Irving Finkel: The Royal Game of Ur](https://youtu.be/WZskjLq040I)

## Recovering a game

If a drop misses, put any extra gems back and move one gem the distance
shown in the panel. Moving the dice again won't change a roll the plugin
has already counted. Returning every gem home clears the game.

Choose **Stop → Resume** to continue a paused turn or **Stop → Reset** to
start over. Reset can reposition pieces, but it can't recreate deleted
pieces or repair duplicate script tags. Undo those edits first, or reload
the ZIP to start a fresh table.

## Editing and building

The current Play setup is in `release.json`. Models use metre dimensions and every piece has an explicit `size`; resting heights and stacks are resolved by Play.

Use Node 24.18, pnpm 12.29 and Python 3. Check out the
[tested SDK revision](https://github.com/probability-nz/sdk/tree/47e451eb06d505d99d22ee5164839bcb41c065ff) alongside Ur as
`../sdk`. Ur only needs the SDK source. You can skip installing dependencies
in the SDK and build without a Probability checkout.

Run `pnpm install --frozen-lockfile` here, then `pnpm build` to package the game.
`pnpm test` runs the plugin tests, rebuilds the ZIP and checks its contents.
Ur’s Vite build bundles `plugin/main.ts` into a self-contained `index.html`.
Ur's packaging script adds its digest and `plugin.entry` to the ZIP's release
manifest and includes the SDK license and credits under `sdk/`.
The source manifest remains playable without the plugin.

Load `dist/mod.zip` in Play, then enable **Settings → Plugins 🧪** at a
synced table. The plugin connects to the same relay as the table. Players
only need the ZIP. To run the browser tests from Probability, set
`UR_ZIP` to the absolute path of this ZIP.

The manifest uses Play release version 2 (`@patchwork.type: probability-release`)
and game type `probability0` with package-relative model references.
Schema definitions remain in Play; do not copy legacy `@probability` schema
hashes or definitions into the release. The build checks these format markers
before packaging, then refreshes file sizes and checksums.

Regenerate the regular Ur tetrahedron with `python3 source/ur-dice/generate.py`, package it with `pnpm build`, then validate both geometry and the ZIP with `python3 scripts/test_dice.py`.

The generator derives the centred geometry, 1.2 mm rounded bevels, smooth normals and four face UV islands with integrated rims from a regular tetrahedron. The original 148-triangle body is unchanged by paint. `paint_texture.py` bakes two black rounded corner markings onto a white body in an embedded 1024px texture, with soft antialiased edges, padded UV islands and mipmap filtering. The paint is flat and does not alter the normals.

The four roll poses use `-acos(-1/3)` (-109.4712206°), 180°, ±60° and zeros. Regeneration updates both `catalog.json` and the embedded glTF face metadata, plus the explicit die sizes in `release.json` so Play does not stretch the mesh. The poses are symmetries of the entire tetrahedron: all four outcomes have the same footprint, silhouette and resting height, while the marked corner changes. The earlier imported D4 files remain as historical source references; regeneration no longer reads them.

The generated die also receives a lossless vertex-welding and cache/fetch-order
pass (`source/ur-dice/optimize_gltf.py`, shared with the tokens generator).
It preserves the complete position, normal and UV data of every triangle.

## Plugin architecture

React renders the panel in `plugin/Panel.tsx`. The Zustand store in
`plugin/store.ts` holds local setup choices, the visible log and available
actions. Each player has a separate store.

`plugin/rules.ts` derives the current phase from the saved turn and evaluates
actions against a board snapshot. It receives human dice randomness as input.
`plugin/practice.ts` connects the rules and the local UI to the shared documents.

The Probability SDK parses Play's URL fragment. Ur's `plugin/connect.ts`
opens the project and game documents over Automerge and Subduction. This plugin handles tagged pieces, dice, board edits,
previews and presence. It uses Automerge directly to read and update the
documents.

The project stores the turn and the last 100 log lines together under
`plugin.ur`. Logs advance after pending moves settle. Older games resume
with an empty log. The visible companion gets first chance to run automatic
actions. Other clients can take over after 300 ms. Board edits remain
replayable because disconnected clients can each believe they are leading.

Run `pnpm typecheck` to check the plugin source. Run
`pnpm exec playwright install chromium-headless-shell` and `pnpm test:e2e`
to check two tabs against a local relay.
