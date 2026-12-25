# DeepTraffic design system

Values are read from `web/css/app.css`, `web/js/charts.js` and `web/js/ui.js`. When this file and the code differ, the code is right and this file needs fixing. Entries marked **proposed** do not exist yet.

## Direction

- **Reader:** a student, a lecturer or an examiner with no machine-learning background, on a phone or a laptop.
- **Task:** understand a road picture, explore what was recorded, check a forecast against what happened, and see how far to trust each result.
- **Feel:** editorial and exact. One loud headline, one large chart, then quiet explanation.
- **Signature:** the line between known and not yet known. The reader drags it through a real day and the forecast sits just past it.
- **One product, separate engines:** the menu follows the reader's task (picture, past traffic, forecast, evidence), not the models. The picture networks, the I-94 counts and the KMITL speeds stay apart: no page mixes their numbers, and none feeds another.
- **One description for every result:** `web/js/context.js` gives each analysis the same facts, and `comparable()` decides whether two may stand side by side. A missing fact is named as missing.
- **Reference:** the owner's Portfolio site for colour and type only. Its layout is not copied.

## Stack

Plain ES modules, hand-written CSS and SVG or canvas charts. There is no build step, framework, Tailwind or animation library, and none should be added for styling. The content security policy in `web/index.html` blocks inline styles in markup and all outside hosts.

## Colour

| Token | Value | Meaning |
|---|---|---|
| `--royal` | `#1f3fe0` | A forecast; also the brand, the main action and the selected choice |
| `--royal-deep` | `#1730b4` | Royal text on white; the unknown side of the hero |
| `--ink` | `#0a1230` | What was counted or measured; body text; dark bands |
| `--sky` | `#c6d3ff` | The 90% range |
| `--band` | `#dbe4fd` | Ranges of hours that are not selected; hover on white |
| `--mist` | `#e8edfb` | Alternate page band |
| `--white` | `#fff` | Page and chart surface |
| `C.normal` | `#6b77a6` | Normal traffic and simple baselines, usually dashed |
| `--soft` | `#465078` | Notes and axis text |
| `--rule`, `--rule-strong` | `#cfd6ee`, `#8793c4` | Dividers; control borders |
| `--red`, `--red-text` | `#d92d1a`, `#b92210` | **Only** a real value outside its range, weak coverage, or a warning |

Red never decorates and never marks an ordinary action. Every colour meaning is repeated by a label, a shape or a dash.

## Type

- **Display:** Archivo variable, weight 800, width 86 to 90%. `.display` runs from 2.5 to 5.25rem and `.title` from 1.6 to 2.5rem.
- **Body:** Anuphan, Thai and Latin, 1.0625rem at 1.55. `.lede` runs from 1.12 to 1.35rem with a 38em limit. `.note` has a 44em limit.
- Thai headings use weight 700, line height 1.22 and no negative tracking.
- Headings balance, paragraphs avoid orphans, and all changing numbers use tabular figures.
- Sentence case everywhere except the hero, which is the one uppercase line.

## Space and layout

- Steps: `--s1` .5rem, `--s2` 1rem, `--s3` 1.5rem, `--s4` 2.5rem, `--s5` 3 to 5.5rem between bands.
- Content width is 84rem with 1.25rem side margins.
- Pages are full-width bands that alternate white and mist. Do not wrap sections in cards.
- Breakpoints: 40rem (switches and totals in columns), 48rem (three inputs), 60rem (two columns), 66rem (full menu), 68rem (verdict beside the chart).
- Nothing may scroll sideways at 320px. A wide table scrolls inside `.scroll`, which shows a shadow on the hidden edge.

## Depth and shape

Square corners, 2px borders on controls, 1px dividers and no drop shadows. Colour bands do the layering.

## Components

| Component | Rule |
|---|---|
| `.button`, `.button.plain` | 3rem high, weight 650. One filled button per group. Colours invert inside `.on-dark` |
| `tabs()` | Radio buttons in a `fieldset`, so arrow keys work. Filled royal when selected |
| `dataset()` | Keeps the task and changes the place, on the past-traffic and forecast pages. Three columns when the task has three places. States the unit of each |
| `.section-nav` | Second row of the header with the pages of the open menu group. Hidden on phones, where the menu lists every page under its group heading |
| `.drop` | File picker with a dashed border, for click, keyboard and drag. The limits stand below it and problems appear beside it |
| `.samples` | Three example pictures, as buttons on the picture page and as links with recorded answers on the Overview. State the source, the date and that they are not labelled |
| `.preview` | The chosen picture on ink, next to the verdict. It is drawn from the pixels the network reads |
| `tally()` | Counts vehicles in the chosen picture: white and royal boxes on a copy of the picture, the number and types in the verdict. Always says it is one moment, not a flow |
| `.answer`, `.shares` | The class name, then one white bar for each class. Always show all three shares |
| `.matrix` | Confusion matrix: label in rows, answer in columns, count and row share in each cell. Darker blue is a larger share |
| `.field`, `.step`, `.check` | Visible label, 3rem controls, native inputs |
| `.bench` and `.verdict` | Chart on white, answer on royal. The verdict gives the number, range, plain-language comparison, warning and reveal, in that order |
| `.alert`, `.miss`, `.held` | Warning, value outside the range, value inside the range |
| `chart()`, `hover()`, `legend()`, `table()` | Every chart has a text description. The day charts also offer a table |
| `about()` | "About this result": the shared facts, the limits and where to go next. Under every page that shows one analysis |
| `.jump` | Links to the next pages. The hover fill is one box that covers both dividers; do not draw it with shadows. A link to another analysis says whether the two may be compared |
| `weekMap()`, `weekdayProfile()` | One series by weekday and hour. Each page passes its own unit; two series are never drawn together |
| `.doubts` | One figure and one sentence for each kind of uncertainty |

## States

- **Hover:** border or fill changes to royal. **Focus:** 3px outline, white on dark. **Disabled:** 40% opacity.
- **Loading:** one sentence. **Failure:** what to do, with a retry button.
- **No forecast:** the verdict turns ink, gives the reason and shows no number.
- **Unusual input:** the error sits beside the field and results disappear until it is fixed.

## Motion

- Tokens: `--ease-out` `cubic-bezier(.22, 1, .36, 1)`, `--press` 80ms, `--quick` 150ms, `--fast` 250ms.
- Colour changes use `--quick`. Buttons dip to 0.97 and steps to 0.95. The phone menu fades in with `--fast`.
- Sliders, charts and forecast numbers change at once. They are used too often to animate, and a moving number is harder to read.
- With reduced motion, nothing plays or moves.

## Words

- Both languages are written side by side with `L(en, th)`.
- Say what a number means before naming its metric. MAE and coverage belong on detail pages.
- The classifier says what a picture **looks like**. It never states speed, cause or live conditions, and never claims to know Thai roads.
- Never call a range a guarantee. Never present I-94 as Bangkok, or a CO₂e scenario as a measurement.
- Never put speed near KMITL and volume on I-94 in one chart, average or score.

## Extending

1. Reuse a token and a component before adding one. Add a value here in the same commit.
2. A new chart uses the colour meanings above.
3. A new page goes in `web/js/pages.js` with its menu group, source line and next links. A new analysis goes in `context.js`.
4. Check 320, 375, 768, 1024 and 1440px in both languages with `npm run e2e`.
