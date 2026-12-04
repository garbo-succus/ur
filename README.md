*::: [🗑️💧](https://garbo.succus.games) PROUDLY PRESENTS :::*

# The Royal Game of Ur

A game for [Probability](https://probability.nz), 2600 years in the making!

![Screenshot of the Royal Game of Ur](./screenshot.png)

RELEASED UNDER [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.en)

* [NEFTALY HERNANDEZ](https://neftaly.com): ART, DEV
* [JOE RICKWOOD](https://joerickwood.github.io/): DEV
* [MISHA TSYATSKO](https://misha_tsyatsko.artstation.com/): ART

## How to play

Each player has seven gems, white or blue. The first player to move all seven gems along the track and off the board wins.

[![Tom Scott vs Irving Finkel: The Royal Game of Ur](https://img.youtube.com/vi/WZskjLq040I/maxresdefault.jpg)Tom Scott vs Irving Finkel: The Royal Game of Ur](https://youtu.be/WZskjLq040I)

## Editing and building

The current Play setup is in `release.json`. Models use metre dimensions and every piece has an explicit `size`; resting heights and stacks are resolved by Play.

Run `npm run build` to package the current working tree into `dist/mod.zip`. This includes uncommitted edits. Load that ZIP with Play → File → Load game, or open this folder through a template URL.

The manifest uses Play release version 2 (`@patchwork.type: probability-release`)
and game type `probability0` with package-relative model references.
Schema definitions remain in Play; do not copy legacy `@probability` schema
hashes or definitions into the release. The build checks these format markers
before packaging, then refreshes file sizes and checksums.

Regenerate the regular Ur tetrahedron with `python3 source/ur-dice/generate.py`, package it with `npm run build`, then validate both geometry and the ZIP with `python3 scripts/test_dice.py`.

The generator derives the centred geometry, 1.2 mm rounded bevels, smooth normals and four face UV islands with integrated rims from a regular tetrahedron. The original 148-triangle body is unchanged by paint. `paint_texture.py` bakes two black rounded corner markings onto a white body in an embedded 1024px texture, with soft antialiased edges, padded UV islands and mipmap filtering. The paint is flat and does not alter the normals.

The four roll poses use `-acos(-1/3)` (-109.4712206°), 180°, ±60° and zeros. Regeneration updates both `catalog.json` and the embedded glTF face metadata, plus the explicit die sizes in `release.json` so Play does not stretch the mesh. The poses are symmetries of the entire tetrahedron: all four outcomes have the same footprint, silhouette and resting height, while the marked corner changes. The earlier imported D4 files remain as historical source references; regeneration no longer reads them.

The generated die also receives a lossless vertex-welding and cache/fetch-order
pass (`source/ur-dice/optimize_gltf.py`, shared with the tokens generator).
It preserves the complete position, normal and UV data of every triangle.
