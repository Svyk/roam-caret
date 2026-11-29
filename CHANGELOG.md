# Changelog

All notable changes to this project follow [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- AI tools: `caret_diagnose` (reports active engine, focused and recent fields with plain-language reasons without leaking note content, and update timing) and `caret_delete_style` (deletes a stored style by name).
- `caret_set_look`: single-level `undo`, `previous` changed-values map, `canvasBecause`, and `did_you_mean` suggestions on unknown keys.
- `caret_get_look`: `describe` setting catalogue by group, `theme`, and `canvasBecause`.
- Occlusion guard: checks whether the caret point is covered by another element on the page (sticky bars, panels, dialogs) and hides the custom caret until uncovered.

### Changed
- Selection colour now applies to selected text in browser-caret, lite, and canvas modes without switching to the canvas engine, honours caret opacity (blending semi-transparent highlights over the theme surface for readable text contrast), falls back to the gradient's first stop when Gradient is on, and updates live on light/dark theme changes.
- Studio preview group stays pinned at full panel width at the top of the drawer while scrolling (unpins on viewports under 560 px tall, preview height capped at 33 vh).
- AI tools reshaped for Tool Hub discovery: registered as `Roam Caret (text cursor)`, compact schemas with settings grouped inside `look` (top-level keys from 0.7 still accepted), and a concise guide.
- Retired the inert Row tint (`rowTypeTint` / `rowTypeTintAmount`) setting from the canvas switch, Studio, and AI tools while keeping saved styles compatible.

### Fixed
- Soft-wrapped text in start-aligned and aligned fields: start-aligned carets measure with an inline marker holding the full grapheme cluster under the caret (using one `Intl.Segmenter` on a short slice for non-ASCII text — Hangul jamo, Indic conjuncts and vowel signs, skin-tone, ZWJ, flag, variation-selector emoji, and combining marks — with a zero-call fast path on ASCII and a code-point scan fallback; `nextCaretGlyph` never returns half a surrogate pair) followed by the rest of its word, taking `y` uniformly across line-start, mid-paragraph, and end-of-paragraph positions (no vertical step under `line-height: normal` or tall fallback glyphs) and drawing no letter inside a solid Box at an upstream line end; `Range` is used for centred, right, justified, and RTL/bidi text plus a single preceding-character read when resolving an upstream soft-wrap boundary in start-aligned text (never while typing), with common-suffix trimming, an RTL regex fast-path that skips neighbour reads for non-RTL paragraphs, physical-adjacency tie-breaking at bidi run boundaries, and fail-safe fallback to the browser caret when a `Range` returns empty rects or the mirror is detached; two-place soft-wrap boundaries are decided by a press-bound primary-button/primary-pointer `clientY` (tracked from press through release, clamped into the field's box, cleared on `pointercancel`, and kept through touch taps and focus transfers until the first measure after release, leaving right/middle clicks untouched) or by one passive capture `keydown` listener (zero DOM reads, calls, or allocations while typing) that records navigation key kinds, consumes a key kind only on a measure whose index or text length changed (preserving it through a move's own scroll and expiring held no-op keys before a later script selection), and keeps the vertical goal column lazily from the drawn caret `x` when an `up`/`down` run starts — preserving it through vertical moves (including clamped ends) and no-op keys, clicks, and scrolls, and unsetting it on real non-vertical selection changes, `input`, IME composition start/end, range selections, and blur; and end-of-paragraph markers use the line block's own top so a second paragraph holding only a zero-width space stays on its line.
- Aligned text (`text-align: center`, `right`, `justify`) and `word-spacing`: the caret mirror now matches the field's content width across `border-box`, `content-box`, side borders, and vertical scrollbar gutters, and single-line overflowing centered/right-aligned inputs stay start-aligned and scrolled without negative shift.
- Per-key typing overhead: `measure()` now reads every field property and the clip chain before writing anything to the mirror so the document flush happens while the mirror is untouched and Blink can take its fast single-line layout path; `ensureMeasurer` forwards `{ verified: true }` in production; the occlusion hit test reuses its last result while typing on the same line and re-checks on focus, line change, scroll, resize, settle, and cover signals; typing in non-host fields (CodeMirror code blocks and Roam Grid cells) runs zero `closest`, `matches`, `getBoundingClientRect`, or allocations per key in lite mode and in CodeMirror (and after the first key caches `_keyNonHost` in Roam Grid cells in canvas mode); caret-host checks use property reads once per update with root and context cached on focus; and canvas mode reuses the pre-write clip reading across frames with zero post-write geometry reads while the existing `ResizeObserver` also watches the focused field's clip chain on focus (unobserved on blur, nothing per key) to drop `_frameClip` and re-apply the clip and paint with the known caret position (no caret measure and no hit test unless the field's own box moved or selection/text length changed, running the box check even on `< 0.5 px` field size deltas and never marking unmeasured state as measured, shared with the settle loop per frame) whenever an ancestor scroller resizes.
- Fields inside static flex or grid items with `z-index` now raise the caret above the item instead of painting behind it.
- Caret at the exact right or bottom edge of a text box now uses the actual right and bottom borders with half-pixel edge tolerance so wrapped end-of-line carets stay visible.
- Read-only and disabled fields are no longer treated as caret hosts, and a field that unlocks from read-only while focused repaints on the next click even at the same offset.
- Plain Line with default `showChar` on now reaches browser-caret mode without running the overlay per key.
- Glow now draws in canvas mode whenever `glow` is on, matching lite mode; `smear` on a Beam no longer switches to the canvas engine.
- Idle Stardust and Idle fade now start at their delay even when blinking is off.
- Torch stops its loop once settled with nothing pulsing; `.rm-topbar` is cached instead of queried on a timer; wheel, scroll, and pointer events with no active caret no longer spin the canvas loop.
- Canvas mode now draws each keystroke in the same frame it is measured (still one measure per key and at most one draw per frame) and shares one clip-chain read within the frame.
- Typing effects (sound, combo, speed demon, pop letters, thunderstrike) fire only for real typing keys inside a caret host, not with Cmd/Ctrl held, during IME composition, or outside a field; `_lastPrintableKey` clears on focus change and expires quickly.
- AI tool writes (`caret_set_look` and `caret_delete_style`) land in memory immediately without overwriting concurrent Studio edits, roll back only untouched keys from a failed write without advancing undo or restoring a stale `activePreset` (and re-mirror rolled-back Depot keys), guard `_setStyleName` after `persistOptions`, and cancel post-unload continuations across `saveStyle`, `importShareCode`, `mirrorToDepot`, and engine startup so a dead runtime never overwrites a reloaded one.
- `caret_set_look` (`style` and `save_as` with `replace_saved`) and `caret_delete_style` handle 0.8 case-variant duplicate styles by picking an exact match first or returning `ambiguous-style` with `matches`; `save_as` refuses `__proto__`, `constructor`, and `prototype`, serializes concurrent calls, and enforces the 48-character limit by Unicode code points; `did_you_mean` treats `colour` as `color` and caller patches use null-prototype objects; all tool `execute` calls accept `null` or no argument and carry an `error` message on failure.
- `caret_diagnose` reports freshly focused fields (including after blurring to the page and refocusing the same field) before their first measure as `"Not measured yet."` and reports the actually running engine after a canvas engine failure.
- Turning Roam Caret off (`enabled: false`) now disposes the measurer mirror and disconnects its theme observer; turning it back on restores both.
- Studio now shows/hides gradient stops 3–4 immediately when stop count changes, updates slider value labels live while dragging, syncs colour swatches on valid hex entry, clears the active style name on live edits before Escape, normalises and persists half-typed numbers on close, and ignores Escape during IME composition.
- `importShareCode` refuses cleanly at the 60-style limit instead of dropping or evicting styles, and `uniquePresetName` avoids reserved names.
- `diagnoseCaret` cleans up its observer and keydown listener on unload or re-run; top-layer dialog fields are exempt from command-palette blocking; followers created mid-composition recognize `input` with `isComposing`; Open settings skips its delayed toast after unload; and fire-and-forget settings writes log failures once.

## [0.8.0] - 2026-11-29

### Changed
- The caret draws in every text field: blocks, the command palette, Find or Create, Roam Depot's search, the text fields in Roam's Settings and in the Studio, and other extensions' panels and dialogs. Password fields and Roam Grid keep the browser caret, and so do number and email fields, which the caret cannot measure. This reverses 0.6.3, which kept Settings and Studio fields on the browser caret.
- Lite mode and canvas mode follow the focused field with the same code. Canvas mode had its own shorter version, which is why several fixes below only applied to one mode. Typing 40 characters in canvas mode now measures the caret 40 times; 0.7.1 measured 94 times.
- In canvas mode a text selection hides the caret, as in lite mode and as the browser does, and the selected text takes the caret colour. 0.7.1 kept drawing the caret at the start of the selection.
- The browser caret is hidden on block textareas only. The old rule also matched every rendered block, so a field shown inside a block inherited a hidden browser caret.

### Fixed
- No caret in a field inside a modal dialog, such as the Strata search panel. A modal `<dialog>`, an open popover and a fullscreen element sit in the browser's top layer, above every z-index, so the caret drew underneath while the field's own caret was hidden. While such a field has focus the caret now joins the top layer through the Popover API, and it is put back above the dialog if the dialog closes and reopens.
- Canvas mode: after Cmd-P the caret sat about 46 px off the palette's search box until a key was pressed. It was measured once, on the first frame of the palette's zoom-in. 0.6.4 fixed this for lite mode only. The ghost caret now moves with the field too, instead of sliding in from where the field started.
- Canvas mode: the caret was hidden behind Roam Depot's browse dialog and any other dialog on a layer above 40; nothing was drawn in the top bar's Find or Create, or in the top 45 px of another extension's panel; and the palette, dialogs and Find or Create showed the browser caret beside the custom one.
- After Cmd-P then Escape, the block had no caret until the next key or click, and a field opened by a palette command got no custom caret. The "palette is open" flag was never cleared: Roam mounts the palette inside `#rm-modal-portal` and the code watched `<body>`'s own children. In 0.7.1 this affected lite mode.
- A caret hidden because a dialog or the Studio covers its field comes back by itself when the cover goes away.
- A field keeps its browser caret whenever the custom caret cannot be drawn there. Before, a block or a preview could be left with no caret of any kind.
- The Studio preview shows the browser caret as well when "Hide Roam's native caret" is off.
- Canvas mode: the last caret stayed on the page after its field was removed while it had focus, for example when a dialog closed.
- Changing the look several times at once could leave the canvas engine running with nothing following the field.
- A settings change in the middle of an accent or IME composition left two carets, and an inline `caret-color` on the field after it lost focus.
- Canvas mode: effects from a preview scrolled out of view no longer draw across the dialog.
- A settings change while Roam is in the background no longer draws the caret in the unfocused window. A real key or click always brings it back, so a missed focus event cannot leave a block without a caret.
- Selection colour on a newly focused field no longer drops when the previous block's editor is removed.

### Known
- The "Selection colour" effect does not activate for a selection inside a text field: the browser reports such a selection as empty to the check the effect uses. Not new in this release.

## [0.7.1] - 2026-11-28

### Fixed
- Thunderstrike or Backspace disintegration left on with Pixel trail off no longer switches the caret to the canvas engine. Neither draws anything without Pixel trail, so the caret was paying for the slower engine with nothing to show.
- The AI tools no longer list `overlayFlicker` and `idleDrift`. Both are stored settings that no caret code reads, so an agent could set them and report an effect that never appeared. A test now fails if a tool lists a setting the caret does not read.

## [0.7.0] - 2026-11-28

### Added
- AI tools. Roam Caret publishes `caret_get_look` and `caret_set_look` on `window.RoamExtensionTools["roam-caret"]`, the registry Tool Hub and Chief of Staff read, so an agent can read the caret's look and change it live. `caret_set_look` takes any look setting, checks every value first and applies nothing if one is invalid, can start from a named style or from the defaults, and can save the result as a style (it will not replace a saved style unless `replace_saved` is true). In Tool Hub, switch on **Roam Caret — allow writing tools** to let an agent change the caret. Nothing runs until an agent calls a tool.

## [0.6.11] - 2026-11-28

### Fixed
- The running version reported by `__ROAM_CURSOR_SMITH_VERSION` and by Diagnose said 0.6.5 in every build since 0.6.5. It now names the release, and a test fails when it and `package.json` differ.

## [0.6.10] - 2026-11-28

### Changed
- Roam's fold arrows, indent guides and bullets no longer animate. Roam sets `transition: 100ms ease-in` on each of them with no property named, which means every property, and that makes each one cost more whenever the page is restyled. One rule now sets `transition: none` on `.rm-caret`, `.rm-multibar` and `.rm-bullet::after`. A forced full restyle went from 63.9 ms to 46.5 ms on a 9,001-element page (-17.45 ms, 95% CI -17.95 to -16.7) and from 36.75 ms to 25.5 ms on a 3,210-element daily page with 22 extension stylesheets loaded (-11.25 ms, CI -11.9 to -10.7). Moving the mouse down a page takes 1.3 style recalculations per move instead of 3.1. Typing is unchanged (75.1 ms per key against 75.4 ms, a tie). svy-theme ships the same rule. A theme or `roam/css` can still set its own transition on these elements.

### Added
- A build test fails when the stylesheet or the bundle holds `transition: all`, a `transition` with no property named, or `transition-property: all`.

## [0.6.9] - 2026-10-15

### Fixed
- The caret stayed at its old spot when content above the field changed size with no key or scroll event: a SmartBlock inserting its block, or a pasted image finishing its upload. It now follows the field. One ResizeObserver also watches the content root around the focused field; when that root changes size, one box read decides whether the caret needs re-placing.

## [0.6.8] - 2026-10-07

### Fixed
- The caret drifted below its line in multi-line text at any font size where `1.5em` is not the field's line-height (a Plexus card zoomed to 69% put it about one line fraction low per wrapped line). A theme rule `div { line-height: 1.5em }` sized the mirror's inner blocks; they now inherit the mirror's font and line-height explicitly.

## [0.6.7] - 2026-10-06

### Fixed
- Inside a zoomed Plexus card the box shows the character after the caret, or nothing at the end of a line, instead of a ghost letter.
- The caret height follows the board's zoom (a page card scales with the board; a counter-scaled note editor stays at 1), so it no longer stands a full line taller than the text when zoomed out.
- A caret at the end of a full line stays on that line instead of dropping to an empty row below.

### Changed
- The caret hides while the board pans or zooms and paints once when it stops; the first focus in a card pulses it briefly so you can see where it landed.

## [0.6.6] - 2026-10-06

### Added
- The caret draws inside Plexus Diagram cards: it is measured in the card's own size and scaled to the board's zoom (at least one device pixel wide), clipped to a scrolling page card, and re-placed on the `plexus-diagram:camera` event.

### Fixed
- A field the caret skips (Roam Grid) keeps the browser caret visible; before, inside a Plexus card the browser caret was hidden and nothing was drawn.

## [0.6.5] - 2026-09-28

### Fixed
- Canvas effects load when installed from Roam Depot. The engine was a second file loaded by a relative import, which Depot cannot serve. It is now inside `extension.js` and still starts only when an effect needs it.
- Canvas effects fire again. Every caret move was treated as the field moving, so trail, flame, thunderstrike, pop letters, move delay, typing blink-hold and newline snap never ran, and Smooth jumped instead of easing.
- The canvas caret keeps blinking when idle. After about a second without input the loop stopped during a blink hold, leaving the caret stuck invisible or solid.
- Unloading or suspending Roam Caret while the canvas engine was still loading no longer brings the lite caret back with no way to remove it.
- A field under a Roam dialog or the command palette no longer draws its caret on top of it.
- Typing with an input method (Japanese, Chinese, Korean, dead-key accents) shows the caret during composition.
- Number and email fields keep the browser's own caret; the custom one could not follow their cursor.
- The Settings preview keeps a caret while Roam Caret is disabled.
- In canvas mode, **Hide Roam's caret** off now leaves Roam's caret visible.

### Changed
- The hidden lite caret stops its blink animation, so reading costs no idle frames.
- Canvas mode measures once per frame while typing instead of on every input, selection and key event.
- Drag-selecting text no longer keeps the position follow running.
- README: install from Roam Depot, a settings table, and the Studio effects list.

## [0.6.4] - 2026-09-28

### Fixed
- The caret no longer stays behind when the field it sits in moves without changing size. The command palette zooms in from half scale, so the caret was measured once at the small first frame and left floating over the list while the field's own caret stayed hidden. A dragged or reflowing Chief of Staff panel, or a hotkey such as Alt-J that shifts the page, did the same. After focus, a palette or panel mount, a transition or animation on the field or a parent, a modifier hotkey, Enter, Escape or a pointer drag, the caret now reads the field's box once per frame until it holds still for four frames, one second at most. Plain typing adds no frame.

## [0.6.3] - 2026-09-24

### Fixed
- The Studio takes typing when you open it from Roam Depot. Roam's Settings dialog pulled focus back into itself one frame after the Studio preview got it, so keys went to the dialog. Focus inside the Studio now stops before that check, and closing the Studio puts focus back on the Open button.
- Opening Roam Depot no longer draws the custom caret in its fields. Roam focuses the first text field in Settings when it opens, and the caret drew there. In Roam Depot and the Studio only the preview draws the custom caret. Name, number and colour fields keep the browser caret. A block still focused under the Studio or the Settings dialog draws nothing.
- The preview caret shows only when it sits wholly inside the preview box. In canvas mode the caret and its effects are clipped to that box.
- Canvas mode stops drawing the last caret when focus leaves a text field.
- Both previews stop their key and input events at the field, as Chief of Staff's composer does. If a listener that runs first cancels a key, the preview types the character itself.

### Changed
- **Styles** sits directly under **Look**, always lists saved and imported styles, and shows the current one. **Save as** puts the name field and **Save** on one row. Save adds the name to Styles and makes it the current look. Copy shares that name. Import adds the code's name to Styles and selects it.
- Each keystroke costs one style recalc less. The measure used to replace the letter under the caret with a new text node every time. It now edits that node in place, as it already did for the line. The glow shadow string is built once per colour, not on every key.

Bench on Readwisenotes (live 0.6.2, before this release), per key against Roam Caret detached: layouts +1.00, style recalcs +1.59, script +2.62 ms at 120 ms; +0.96, +0.87, +2.45 ms at 30 ms. A profiled run put all Roam Caret code at 0.115 ms per key of self time, no function above 0.04 ms. The rest of the script gap is the one allowed forced layout and noise: it moved from +2.6 to +5.6 ms between identical runs. In Roam's own Chromium, a new text node per measure costs one style recalc and an in-place edit costs none. So this release should drop the recalc gap by one. That is not re-benched until it is live.

## [0.6.2] - 2026-09-24

### Fixed
- Studio preview accepts typing. The key is no longer stopped before it reaches the box.
- Opening Studio hides the page caret, so it does not sit on top of the panel. Studio controls keep the browser caret. The preview still uses the custom one.

## [0.6.1] - 2026-09-24

### Fixed
- Typing in the Studio preview and in the preview on the Roam Caret tab works. Roam's key handler no longer swallows the keys. Escape still closes the Studio.
- **Style name**, **Save style** and, when Look is Custom, **Saved styles** now sit directly under **Look** on the Roam Caret tab, above Shape and the colours.

## [0.6.0] - 2026-09-24

### Changed
- The caret measures once per frame, after the key, not inside the input event. Typing, selection, and scroll in the same frame share that one measure.
- Whether the command palette is open is checked on focus, not by watching every DOM change on the page.
- Long blocks lay out only the current paragraph. Earlier paragraphs are cached until the width or the font changes.
- **Style name** and **Save style** store a look under a name. **Look** lists it. When Look is Custom, **Saved styles** appears so you can load one. A copied share code is that name plus the look. Importing the README example adds **Teal**.
- Selected text in the focused field uses the caret colour. The colour is set when the field is focused, not on each key.

### Fixed
- Diagnose can suspend and resume the caret for a bench without writing settings or the graph.

Live before/after key timings were not re-run. The Roam window was not idle.

## [0.5.2] - 2026-09-24

### Fixed
- Find or Create puts the caret on the text line, after the search icon, instead of a short bar in the middle of the field.
- A field that changes size after the keystroke (Chief of Staff grows its composer) is measured again, so the caret does not stay on the old box.

## [0.5.1] - 2026-09-23

### Changed
- The caret now draws in Roam's own text fields: the command palette search, Find or Create Page, Roam Depot settings inputs and textareas, and any other visible text field in a dialog. Password fields, checkboxes, buttons, selects, Roam Grid and Plexus keep the browser caret.
- The caret sits one layer above the field's highest positioned ancestor, read once when the field gets focus. In the command palette (portal at 1000) it is drawn at 1001, inside the field. A block caret stays at 40.
- While the command palette is open, only its own search field gets a caret. A block still focused behind the dialog shows none.
- The browser caret on a field is hidden only while the overlay shows, and its previous inline value comes back on blur, on unload and on the switch to plain Line. Turning off "Hide Roam's native caret" leaves it visible.
- Plain Line colours the browser caret in the same fields, including the palette search and Depot settings.
- Text inputs are measured as one line that scrolls sideways, centred in the field the way Chrome draws it. The caret in an input is at most 1.5 times the font size tall, so a Blueprint field whose line height equals its height does not stretch it to the full field.

### Fixed
- A dialog that unmounts its focused field no longer leaves a caret behind.

## [0.5.0] - 2026-09-23

Roam Depot prep: speed first, then the fixes from the Opus review.

### Changed
- A plain Line (Line shape, glow off, letter off, no gradient, no canvas effect) now colours the browser's own caret with `caret-color`. No overlay, no mirror, no work per keystroke. The browser draws it about 1px wide.
- The overlay path does one forced layout per keystroke. The textarea box is read once, inside the measure. Scroll offsets are never read after the overlay write. The command-palette check is a flag kept by a MutationObserver, not a `querySelector` per key.
- Blink runs on one Web Animations handle, restarted on input, arrow-key moves and clicks. Blink speed, balance, delay and opacity now work in lite mode. The blink period matches canvas mode (2.5 s divided by speed), so the default lite blink is slower than the old fixed 1.06 s.
- `window.__ROAM_CARET_DIAG.measures` now times the whole caret update, style writes included.
- Gradient, Line serifs, breathing blink, idle fade, selection colour, row tint, typewriter sound and movement delay switch to canvas mode, which draws them. In lite mode they did nothing.

### Fixed
- Show letter no longer draws a second letter on Line or Beam. On Box it uses the block's font and line height. The letter is drawn in the block's text colour or its inverse, whichever is easier to read on the caret colour.
- Light Roam on a dark OS now uses the light caret colour. Lite and canvas mode read the theme from Roam's own classes only (`bp3-dark`, `rm-dark-theme`, `roam-body.dark`, `bt-theme-dark`). The Studio panel follows the same theme.
- The Studio preview shows the caret. Only a caret in a preview textarea is raised above the panel. Block carets stay under the command palette.
- A caret scrolled out of its scroll container, for example under the top bar, is hidden.
- The caret comes back as soon as the command palette closes.
- The Depot Look menu stays on the chosen built-in or imported look. Editing the look by hand switches the menu to Custom.
- A share code is named after the active look, or after the shape for a custom look. If an imported name already belongs to a different look, the import is saved as "Name 2". Importing the same look twice does not duplicate it, and built-in names are never shadowed.
- Colour fields ignore a partial hex while you type instead of resetting to the default green.

## [0.4.2] - 2026-09-22

### Fixed
- The settings preview and Studio demo show the caret again. Depot dialogs no longer hide the block caret. The command palette still uses the browser caret.

## [0.4.1] - 2026-09-22

### Fixed
- Lite overlay stays off the command palette and Find-or-Create; native caret remains there. No beam on the dimmed page behind modal overlays.

## [0.4.0] - 2026-09-22

### Changed
- Speed tune: canvas engine split into lazy-loaded `engine.js`; lite caret dedupes by element identity; mirror style cache drops on theme or zoom change.
- Install URL is `https://svyk.github.io/roam-caret` (repository rename to `roam-caret`). The old `roam-cursor-smith` Pages URL stops working after the GitHub repo rename.

## [0.3.3] - 2026-09-19

### Fixed
- Blink restart no longer reads `offsetWidth` on the input path (no forced reflow per keystroke); the CSS animation resets via WAAPI `currentTime`.
- Scroll/resize remeasure is gated: no-op when disposed or no active text target, and unrelated overflow scrolls (sidebar, autocomplete) are ignored unless the scrolled node is an ancestor of the active textarea. Scroll listeners are `{capture, passive}`.
- Unchanged overlay style values (transform/width/height/background/border/boxShadow) are no longer rewritten on every measure.
- Window blur hides the lite caret when `hideOnWindowBlur` is on; focus restores it.
- IME composition hides the caret and skips measuring until `compositionend`.

### Added
- `window.__ROAM_CARET_DIAG` exposes a ring of the last 20 measure durations in ms.

## [0.3.2] - 2026-09-19

### Fixed
- Lite caret remeasures on page scroll.

## [0.3.1] - 2026-09-19

### Fixed
- Depot preview textarea inherits panel colors (no white UA box on dark theme).
- Native caret hidden in preview; spellcheck disabled.
- Depot buttons show labels (`action.content`) instead of empty squares.

### Changed
- Removed Match Svy Theme row and builtin Svy preset from product UI.
- Example share code in README (name `Example`).
- LICENSE header simplified (MIT only).

## [0.3.0] - 2026-09-19

### Added
- Native Roam Depot tab (Roam Caret) with write-through `cs-*` mirrors; blob `options` stays source of truth.
- Command `Roam Caret: Open settings` (Depot tab) and `Roam Caret: Studio` (Blueprint overlay).
- Lite **Beam** shape and builtin **Svy** preset.
- Match Svy Theme colors (read-only CSS variables).

### Changed
- Product name Roam Caret. Repo / Pages URL unchanged.
- Studio no longer uses Thymer panel chrome.

### Removed
- User-facing port lede. Thymer `tps-*` settings CSS from the boot bundle.

## [0.2.0] - 2026-09-19

### Added

- Lite caret path: event-driven CSS `transform` overlay with no `requestAnimationFrame` when canvas-only effects are off.
- Persistent offscreen caret measurer (`src/caret-measure.js`) shared by lite and canvas.
- Builtin **Fast** preset. `needsCanvas()` chooses lite vs canvas.
- `schemaVersion: 2` migrates 0.1.x saved options so smear / pop-letters / flame-trail default off once.

### Changed

- Default look is still Box + showChar. Smear, pop-letters, and flame-trail now default off.
- Settings panel CSS injects only while the overlay is open.
- Canvas engine reads the measurer cache and parks idle (no 100ms heartbeat).
- Skip `.rg-root` / `.pxd-root` textareas (native caret; Beam zoom pitfall).

### Removed

- Thymer host path: `listview-caret`, `g_range`, body-subtree caret/modal observers, per-frame `window.__csDebug`.

## [0.1.1] - 2026-09-07

### Fixed

- Opaque settings panel and overlay (`Canvas` fill, z-index 10000) so Linked References no longer show through.
- Hide Svy Theme caret overlay while Smith is active (`body.cs-active`).
- Strip upstream Thymer/akaready header chrome from the settings panel.

## [0.1.0] - 2026-09-07

### Added

- Roam Depot port of Cursor Smith: canvas caret, settings overlay, command palette, generic caret path, hide-native default on.
