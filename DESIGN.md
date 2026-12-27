# resx-lint Design System

How the web editor looks and behaves. The values live in `src/ResxLint/wwwroot/css/tokens.css`; this file says how to use them.

## Principle

One question per screen: *Which project? What is missing? Is this translation good? What is broken?* The main button of a screen is always the next step ("Translate 9 missing"), and there is only one. Words come before icons, and the texts of the app come before the interface.

## Structure

- **Header:** logo (back to Projects), project switcher, the tabs Texts, Review and Check with their counts, theme, Settings.
- **Projects:** progress per language and the next step of each file. With no project yet, the folder picker is the screen.
- **Texts:** languages on top, then search and filters, then the list with the selected key in every language, or the table.
- **Review:** one translation at a time, narrow column, keys `A` `E` `R` `S`.
- **Check:** problems grouped by cause, each with its effect on the app and its fix.
- **Bottom bars:** progress of a long task and unsaved texts. `--dock` holds their height, so nothing ends under them.
- **Messages:** one at a time, above the bars, with Undo when there is something to undo. Dialogs only for a decision or a form.

## Color

Each token has its light and dark value on one line with `light-dark()`. Without a saved choice the page follows the system; the button in the header saves `data-theme="light|dark"` on `<html>`. Screens use token names, never color values.

| Token | Use |
|---|---|
| `--bg`, `--panel`, `--sunken` | page, surfaces, tracks and groups |
| `--line`, `--field-line` | dividers; edge of fields (3:1 or more) |
| `--ink`, `--soft` | text, secondary text |
| `--brand`, `--on-brand`, `--brand-bg` | main action, its text, selection |
| `--ok`, `--warn`, `--bad` + `-bg` | done, to review, missing or wrong |

Text has a contrast of at least 4.5:1. A state is never only a color: it also has a word.

## Type

Inter for the interface; JetBrains Mono for keys, codes and paths. Sizes `--t-small` (13px), `--t-body` (15px), `--t-large` (18px), `--t-title` (22px), and `--t-say` (24px) only for the text under review.

## Shape

`--r-control` (8px) for buttons, fields and labels; `--r-panel` (12px) for panels and dialogs. Only things that float (menus, messages, dialogs) have a shadow.

## Motion

Motion explains a change; nothing moves for decoration, and nothing moves on hover.

| Token | Use |
|---|---|
| `--fast` 150ms | feedback of a control |
| `--slow` 280ms | change of screen, dialogs, bars, messages |
| `--meter` 600ms | a progress bar moving to its new value |

Everything decelerates (`--ease`). The line under the tabs slides to the new tab. In Review, an approved card leaves to the right and a rejected one to the left. The next card appears after the first starts to leave, because two texts over each other cannot be read. With `prefers-reduced-motion`, positions change at once and only short fades remain.

## Layers

Menus use the popover API and dialogs use `<dialog>`, so both are in the browser's top layer and need no z-index. Only the header, the bottom bars and the fixed cells of the table have one.

## Code

- Native CSS and ES modules, no build.
- Colors only in `tokens.css`.
- Repeated pieces (button, meter, label, menu, dialog) come from `js/ui.js` and `css/base.css`.
