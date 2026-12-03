# Fonts

The typefaces the font picker in Settings offers. All of them are bundled here
rather than loaded from a CDN, so the dashboard keeps working offline and
nothing about the user leaves the machine.

| File | Font | Author | Licence | Source |
|---|---|---|---|---|
| `minecraftfont.woff2`, `minecraftfont.woff` | Minecraft | — | — | Shipped with the project since before this record; origin unknown. |
| `pressstart2p.woff2` | Press Start 2P | CodeMan38 | SIL Open Font License 1.1 | https://fonts.google.com/specimen/Press+Start+2P |
| `vt323.woff2` | VT323 | Peter Hunt | SIL Open Font License 1.1 | https://fonts.google.com/specimen/VT323 |
| `silkscreen.woff2` | Silkscreen | Jason Kottke | SIL Open Font License 1.1 | https://fonts.google.com/specimen/Silkscreen |
| `pixelifysans.woff2` | Pixelify Sans | Stefie Justprince | SIL Open Font License 1.1 | https://fonts.google.com/specimen/Pixelify+Sans |
| `dotgothic16.woff2` | DotGothic16 | Fontworks | SIL Open Font License 1.1 | https://fonts.google.com/specimen/DotGothic16 |
| `jersey10.woff2` | Jersey 10 | Sarah Rick | SIL Open Font License 1.1 | https://fonts.google.com/specimen/Jersey+10 |

Everything but `minecraftfont.*` is the **latin subset** Google Fonts serves,
taken from the `fonts.gstatic.com` URLs that a
`https://fonts.googleapis.com/css2?family=...` request returns. Latin only,
because the extra subsets would multiply the size for characters the
dashboard's own text never uses - DotGothic16 in particular is a Japanese
family whose full version is megabytes. Anything outside the subset falls back
to the next family in the stack; see `font_options` in `js/vars.js`.

The whole folder is ~90 KB, but a visitor downloads only the one font they have
picked: a browser fetches an `@font-face` file lazily, when text on screen is
actually set in it.

## Adding another one

1. Drop the `.woff2` in here and add a row above.
2. Add an `@font-face` block in `css/main.css`, next to the others.
3. Append an entry to `font_options` in `js/vars.js` - `id` is what gets saved,
   `label` is what the dropdown shows, `stack` ends with a generic family so
   there is something to fall back to.

A system family needs step 3 alone. Removing one is safe too: a saved `id` that
no longer exists falls back to the default.

`minecraftfont.woff` is not referenced by any stylesheet; only the `.woff2` is
loaded.
