# Bomb Busters web asset pack

This archive contains the original implementation specification and eight mission documents, plus original illustrative artwork, vector game pieces, interface icons, synthesized audio, and CSS font stacks. It is not an official asset pack or a game implementation.

## Installation

Copy `public/assets/` into the public/static directory of your web application. Asset URLs then resolve as `/assets/wires/wire-blue.svg`, `/assets/equipment/stabilizer.svg`, etc. Import `/assets/fonts/fonts.css` or copy its custom properties into your stylesheet. The design and mission Markdown files are unchanged.

## Contents

| Directory | Files |
|---|---:|
| `audio/` | 26 |
| `backgrounds/` | 3 |
| `board/` | 11 |
| `branding/` | 4 |
| `characters/` | 7 |
| `equipment/` | 16 |
| `fonts/` | 1 |
| `illustrations/` | 5 |
| `missions/` | 5 |
| `tokens/` | 8 |
| `ui/` | 32 |
| `wires/` | 5 |

## Integration conventions

- **Wire faces:** SVG viewBox `0 0 64 128` with a transparent exterior. Overlay wire values at x=32, y≈21 and y≈115 using centered bold light-colored text. Values are not baked into the art. The back is identical for every hidden wire; do not expose the actual type or value through URLs, markup, or accessibility labels sent to other players.
- **Wire stand:** viewBox `0 0 320 44`; scale its width to the tile row. This is a decorative rail, not a layout constraint.
- **Equipment and character art:** square illustrations; equipment and character backs are 128×180. Render card names, values, descriptions, and state controls in HTML. Equipment illustrations include False Bottom for later missions. Portraits are WebP with a cream background rather than transparent cutouts.
- **Detonator:** face and needle share a `0 0 128 128` viewBox. Overlay the needle at the same size and rotate around its center `(64,64)`; CSS `transform-origin: 50% 50%`. The unrotated needle points upward. Clockwise sector centers: 5 players = 30°, 4 = 90°, 3 = 150°, 2 = 210°, skull = 270°, instruction sector = 330°. Keep the actual dial state and failure logic in the game engine.
- **Tokens:** viewBox `0 0 64 64`. Overlay info numbers centered at x=32, y≈43 in light text; overlay `marker-uncertain.svg` over either red or yellow marker at the same dimensions. Render validation tokens on the relevant numbered track cells.
- **Mission cards:** 128×180 templates. Render all rules, mission numbers, and setup information dynamically from your mission definitions; artwork is decorative.
- **Board:** `board-background.webp` is a low-contrast 512×512 texture. Use HTML/CSS for track cells, slots and responsive player layout. Background illustrations are 1280×720 with centered artwork; smaller character and mission art originates from an approximately 352×352 image cell.
- **UI icons:** 32 original 24×24 SVGs with `currentColor` strokes. Inline the SVG or use it as a CSS mask to set the color. External `<img>` elements generally render the default black stroke.
- **Fonts:** `fonts/fonts.css` defines three named font stacks with system fallbacks. No font binaries are bundled. Install or obtain appropriately licensed font files separately if you require the exact named faces.
- **Audio:** 23 mono sound effects and three original synthesized instrumental tracks, 44.1 kHz Ogg Vorbis. Music is constructed as an eight-bar loop; use the browser's loop setting and apply separate user-controlled music/effects volume. Test target browsers and transcode to another supported format if necessary. Files were checked for valid audio duration, but not auditioned in a browser.

## Scope and rights

The artwork is newly generated or drawn as editable vector geometry; it is not a scan of the publisher's art. The logo is a simple custom title treatment, not the publisher's official logo. The name, underlying game material, and any derivative character or branding designs may still implicate third-party rights; verify permissions before public or commercial distribution. No animations, game configuration data, official audio, or font binaries are included. Visual proportions and illustrations are web-oriented interpretations rather than exact physical replicas.
