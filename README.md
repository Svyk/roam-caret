# Roam Caret

Lite CSS caret for Roam Research. Canvas only when an effect needs it. A plain Line (glow off, no effects) colours the browser's own caret and runs no code per keystroke. Native settings live under **Settings → Roam Depot → Roam Caret**. Command palette: Open settings / Studio / Toggle / Random look / Cycle preset / Diagnose.

Saved options use a JSON blob (`options`) as source of truth; selected fields mirror to `cs-*` keys for Roam Depot. Roam Grid textareas (`.rg-root`) keep the native caret. Inside a Plexus Diagram board (`.pxd-root`) the caret follows the board's zoom and is clipped to the card; Plexus sends `plexus-diagram:camera` when it pans or zooms.

## Install

In Roam: **Settings → Roam Depot → Browse**, search for **Roam Caret**, and install. Settings are under **Settings → Roam Depot → Roam Caret**.

## Settings

| Setting | What it does |
|---|---|
| Enabled | Turns the custom caret on or off. Off restores Roam's own caret. |
| Look | A built-in look, a saved style, or Custom. |
| Styles / Save as | Your saved and imported styles. See [Styles](#styles). |
| Shape | Line, Beam, Box or Underline. |
| Color (light) / Color (dark) | Caret colour for each Roam theme. Dark is used when Roam is dark, not when only the OS is. |
| Width (px) | Line and Beam width. |
| Glow | Soft halo around the caret. |
| Blink | Blink on or off. Speed, balance and delay are in the Studio. |
| Show letter in Box | Draws the letter under a solid Box caret. |
| Hide Roam's caret | Hides the browser caret while the custom one shows. |
| Hide when window unfocused | Hides the caret when Roam is not the focused window. |
| Copy share code / Share code to import / Import | Share a look as a code, or import one. |
| Open Studio | Every option with a live preview. |
| Preview | A field to try the current look. |

The **Studio** adds selection colour, blink timing, and the canvas effects: smooth movement, smear, trail, flame trail, pop letters, backspace disintegrate, thunderstrike on Enter, stardust, speed sparks, energy, CRT, torch overlay, idle fade, ghost caret, combo, screen shake, typing sounds and gradient colours. Canvas mode loads only when one of those canvas effects is on.

## Example share code

A teal Beam with glow and no effects, named Teal. Paste it into **Share code to import** on the Roam Caret tab (or in Studio), then press **Import**. The Look menu then shows Teal, and so does Styles.

```
eyJfX25hbWUiOiJUZWFsIiwiY3Vyc29yU3R5bGUiOiJCZWFtIiwiY29sb3JEYXJrIjoiIzVlZWFkNCIsImNvbG9yTGlnaHQiOiIjMDA2OTVlIiwiZ3JhZGllbnRFbmFibGVkIjpmYWxzZSwiZ3JhZGllbnRDb3VudCI6MiwiZ3JhZGllbnREYXJrMSI6IiMzOWZmMTQiLCJncmFkaWVudERhcmsyIjoiIzAwZDRmZiIsImdyYWRpZW50RGFyazMiOiIjYjE0YWZmIiwiZ3JhZGllbnREYXJrNCI6IiNmZjJlODgiLCJncmFkaWVudExpZ2h0MSI6IiMxZjhhM2IiLCJncmFkaWVudExpZ2h0MiI6IiMwMDc3YjYiLCJncmFkaWVudExpZ2h0MyI6IiM3MDI4YzgiLCJncmFkaWVudExpZ2h0NCI6IiNjMjE4NWIiLCJjYXJldFdpZHRoUHgiOjMsImN1cnNvck9wYWNpdHkiOjEsImdsb3ciOnRydWUsInNob3dDaGFyIjp0cnVlLCJsaW5lU2VyaWZzIjpmYWxzZSwidW5kZXJsaW5lV2lkdGhQeCI6MCwiYm94SG9sbG93IjpmYWxzZSwiYm94SG9sbG93V2lkdGgiOjIsImJsaW5raW5nRW5hYmxlZCI6ZmFsc2UsImJsaW5rU3BlZWQiOjEuMiwiYmxpbmtPbk9mZkJhbGFuY2UiOjAuNSwiYmxpbmtEZWxheU1zIjowLCJibGlua0JyZWF0aGluZyI6ZmFsc2UsImJsaW5rQnJlYXRoRGVwdGgiOjAuMiwic21vb3RoRW5hYmxlZCI6ZmFsc2UsInNtb290aFN0b3BCbGlua2luZyI6dHJ1ZSwic21vb3RobmVzcyI6MC4xNSwiY2F0Y2hVcFNwZWVkIjowLjU1LCJtYXhDYXRjaFVwU3BlZWQiOjAuODUsInNtb290aEFkYXB0aXZlIjp0cnVlLCJzbmFwT25OZXdsaW5lIjp0cnVlLCJtb3ZlRGVsYXlNcyI6MCwic21lYXIiOmZhbHNlLCJzbWVhclN0aWZmbmVzcyI6MC42LCJzbWVhclRyYWlsaW5nU3RpZmZuZXNzIjowLjQsInNtZWFyRGFtcGluZyI6MC44LCJzbWVhclRhcGVyIjpmYWxzZSwic21lYXJUYXBlckFtb3VudCI6MC43LCJwb3BMZXR0ZXJzIjpmYWxzZSwicG9wUmFpbmJvdyI6ZmFsc2UsImZsYW1lVHJhaWwiOmZhbHNlLCJiYWNrc3BhY2VEaXNpbnRlZ3JhdGUiOmZhbHNlLCJ0aHVuZGVyc3RyaWtlIjpmYWxzZSwidGh1bmRlcnN0cmlrZVNpemUiOjIsInRodW5kZXJzdHJpa2VTdHJlbmd0aCI6MC41LCJzdGFyZHVzdEVuYWJsZWQiOmZhbHNlLCJzdGFyZHVzdEFsd2F5c09uIjpmYWxzZSwic3RhcmR1c3REZWxheU1zIjoyMDAwLCJzdGFyZHVzdFJhdGUiOjEsInN0YXJkdXN0T3JiaXQiOmZhbHNlLCJzdGFyZHVzdE9yYml0UmFkaXVzIjoyMiwic3BlZWREZW1vbiI6ZmFsc2UsInNwZWVkRGVtb25TcGFya3MiOnRydWUsInNwZWVkRGVtb25TZW5zaXRpdml0eSI6MSwic3BlZWREZW1vblNwYXJrUXVhbnRpdHkiOjEsInNwZWVkRGVtb25TcGFya1RyYWlsIjowLCJlbmVyZ3lFZmZlY3QiOmZhbHNlLCJlbmVyZ3lTcGVlZCI6MSwiZW5lcmd5QXVyb3JhIjpmYWxzZSwiY3J0RWZmZWN0IjpmYWxzZSwidHJhaWxMZW5ndGgiOjEwLCJ0cmFpbEZhZGVNcyI6NDUwLCJ0b3JjaEVmZmVjdCI6ZmFsc2UsIm92ZXJsYXlGb2xsb3dNb2RlIjoiY2FyZXQiLCJvdmVybGF5UmFkaXVzIjoyNTAsIm92ZXJsYXlEYXJrbmVzcyI6MC43LCJvdmVybGF5SW50ZW5zaXR5IjowLjEsIm92ZXJsYXlDb2xvciI6IiNmZjk2M2MiLCJvdmVybGF5RmxpY2tlciI6ZmFsc2UsIm92ZXJsYXlCbGlua1N5bmMiOmZhbHNlLCJvdmVybGF5QmxpbmtEZXB0aCI6MC4yNSwib3ZlcmxheVNwZWVkIjowLjIyLCJpZGxlRmFkZUVuYWJsZWQiOmZhbHNlLCJpZGxlRmFkZURlbGF5TXMiOjQwMDAsImlkbGVGYWRlVG8iOjAuMjUsImlkbGVEcmlmdCI6ZmFsc2UsInNlbGVjdGlvbkNvbG9yRW5hYmxlZCI6ZmFsc2UsInNlbGVjdGlvbkNvbG9yRGFyayI6IiNmZmQxNjYiLCJzZWxlY3Rpb25Db2xvckxpZ2h0IjoiI2IwNmYwMCIsInJvd1R5cGVUaW50IjpmYWxzZSwicm93VHlwZVRpbnRBbW91bnQiOjQ1LCJnaG9zdEVuYWJsZWQiOmZhbHNlLCJnaG9zdE9wYWNpdHkiOjAuMywiZ2hvc3RMYWciOjAuMDgsImNvbWJvRW5hYmxlZCI6ZmFsc2UsImNvbWJvVGhyZXNob2xkIjoyNSwiY29tYm9HbG93Ijp0cnVlLCJjb21ib1Nob3dlciI6dHJ1ZSwic2hha2VFbmFibGVkIjpmYWxzZSwic2hha2VTdHJlbmd0aCI6Mywic2hha2VEdXJhdGlvbk1zIjoxODAsInNvdW5kRW5hYmxlZCI6ZmFsc2UsInNvdW5kVm9sdW1lIjowLjE1LCJzb3VuZFBpdGNoIjoxLCJzb3VuZFZhcmlhdGlvbiI6MC4yNX0
```

## Styles

Directly under **Look** on the Roam Caret tab:

- **Styles** lists every style you saved or imported, whatever Look is set to, and shows the current one. Pick a style to use it.
- **Save as** is a name field and a **Save** button on one row. Type a name and press **Save**. The look is stored under that name, Styles shows it, and it becomes the current look. An empty name saves under the shape (Beam, Line, Box, Underline). Saving an existing name updates that style. Built-in names, `Custom` and `Current` are refused.

**Copy share code** copies the current style's name and its look, nothing else. **Import** adds the code's name to Styles and selects it.

## Where the caret draws

Every text field: blocks, the command palette, Find or Create, Roam Depot's search, the text fields in Roam's Settings and in the Studio, and other extensions' panels and dialogs.

- A field inside a modal `<dialog>`, an open popover or a fullscreen element is in the browser's top layer, above every z-index. While such a field has focus the caret joins the top layer through the Popover API, so it shows above the dialog. Nothing is added inside the other extension's dialog.
- Password fields, Roam Grid (`.rg-root`), and read-only or disabled fields are skipped. So are number and email fields and contenteditable editors, which the caret cannot measure.
- A field keeps its browser caret whenever the custom caret cannot be drawn there. The browser caret is hidden only while the custom one is painted.
- A field covered by the Studio, a Roam dialog, or any sticky bar or panel sitting over the caret's spot hides the custom caret instead of painting over the cover, and with the command palette open only its own search box (or a top-layer dialog) draws. The caret comes back by itself when the cover goes away.
- A text selection hides the caret, as the browser does, and the selected text takes the selection colour (when enabled) or the caret colour — in every mode, without switching to the canvas engine.

## AI tools

Roam Caret publishes four tools on `window.RoamExtensionTools["roam-caret"]` (named **Roam Caret (text cursor)**), the registry that [Tool Hub](https://github.com/Svyk/roam-tool-hub) and Chief of Staff read. With Tool Hub installed, an AI agent can inspect, design, or troubleshoot your caret live. That covers agents on Roam's local MCP and, through Tool Hub's chat bridge, Roam's built-in chat.

| Tool | Kind | What it does |
|---|---|---|
| `caret_get_look` | read | Returns the current look, active style, built-in and stored style names, theme, and `canvasBecause`. Pass `describe` (`all`, `shape`, `colour`, `blink`, `movement`, `effects`, `torch`, `selection`, or `sound`) to list settings with type, range, options, default, current value and meaning. |
| `caret_set_look` | write | Changes settings live inside `look` (for example `{"look":{"cursorStyle":"Beam","glow":true}}`). Checks every value first and applies nothing if one is invalid, returns `previous` and `canvasBecause`, can start from a named `style` or `from_default`, save with `save_as`, or revert the last change with `undo: true`. |
| `caret_diagnose` | read | Reports which engine is active, the field in focus now and up to 8 recent field outcomes with the plain reason Roam Caret drew or left the browser caret (without leaking note text), plus median and p90 update timing. |
| `caret_delete_style` | write | Deletes one stored style by name. Built-in styles cannot be deleted. |

Top-level look keys from 0.7 still work in `caret_set_look`.

Changing the caret is a writing tool, and Tool Hub keeps writing tools off for a newly seen extension. In Tool Hub's settings, switch on **Roam Caret (text cursor) — allow writing tools**. The built-in chat still asks before each change unless you allow Roam Caret for that chat, and deleting a stored style always asks for confirmation.

Try: "Make my caret a thin teal beam with a soft glow, then save it as Teal."

The tools are a plain object that runs only when an agent calls it. Roam Caret adds no listener, timer or network call for them.

## Fold arrows and indent guides

Roam puts a 100 ms transition on every fold arrow, indent guide and bullet with no property named, so each one costs more whenever the page is restyled. Roam Caret turns that transition off: fold arrows turn and fade at once, and a full restyle of a 9,000-element page takes 46 ms instead of 64 ms. To get the animation back, add this to `roam/css`, which loads after extensions:

```css
.rm-caret, .rm-multibar { transition: all 100ms ease-in; }
```

## Commands

- Roam Caret: Open settings
- Roam Caret: Studio
- Roam Caret: Toggle on/off
- Roam Caret: Random look
- Roam Caret: Cycle preset
- Roam Caret: Diagnose caret (5s)

## License

[MIT](LICENSE).

## Development

`npm ci --ignore-scripts --no-audit --no-fund`, then `npm run check` (build, secret scan, tests, generated-file drift). Source is `src/`; `extension.js` and `extension.css` are generated. To test a build before release, add `https://svyk.github.io/roam-caret` under **Settings → Roam Depot → Developer mode → Developer Extensions → URL** (no `/extension.js`). The running version is `window.__ROAM_CURSOR_SMITH_VERSION`.
