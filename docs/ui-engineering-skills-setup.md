# UI engineering skills

Set up on 23 December 2026 in a Linux cloud workspace, for this project only. The request named OCR_Center; the owner asked for it to be applied to DeepTraffic. OCR_Center was not touched.

## Installed

Each source was cloned and read before installation. All five are instructions in Markdown, with one CSS file; none contains an installation script, asks for credentials or adds a dependency.

| Skill | Source and commit | Licence | Downloaded | Reviewed | Installed | Found by `skills list` |
|---|---|---|---|---|---|---|
| better-interface | [jakubkrehel/skills](https://github.com/jakubkrehel/skills) `2c72762` | MIT | Yes | Yes | Yes | Yes |
| interface-design | [Dammyjay93/interface-design](https://github.com/Dammyjay93/interface-design) `2f9be32` | MIT | Yes | Yes | Yes | Yes |
| baseline-ui | [ibelick/skills](https://github.com/ibelick/skills) `301548b` | MIT | Yes | Yes | Yes | Yes |
| transitions-dev | [Jakubantalik/transitions.dev](https://github.com/Jakubantalik/transitions.dev) `8c8f245` | Own licence: free in commercial products, no republishing of the collection | Yes | Main file, licence and the recipes considered; the rest scanned for commands and links | Yes | Yes |
| improve-animations | [emilkowalski/skills](https://github.com/emilkowalski/skills) `82d613b` | MIT | Yes | Yes | Yes | Yes |

Installed files are identical to the reviewed clones. The installer was `skills` 1.12.2 with its telemetry off, and only the named skill was taken from each repository.

**On another computer,** the skills are not there until you run this in the repository:

```bash
npx skills@1.12.2 install --agent claude-code
```

`skills-lock.json` pins the commits above. The skill files go to `.claude/skills/`, which Git ignores here. That also avoids republishing the transitions.dev collection in a public repository.

**Not checked:** starting a new Claude Code session and calling each skill by name. In this session their instructions were read from the files and followed.

## What fits and what does not

- **better-interface** only coordinates seven other `better-*` skills. Those were not on the approved list, so they were not installed. By its own rules, each area below counts as "not reviewed by its owner skill". The audit used its severity scale and list of blocking faults.
- **baseline-ui** requires Tailwind, `motion/react` and `cn`. None was added. Its rules on spacing, type, motion and errors were applied in plain CSS. The tight heading tracking stays because it is part of the brand.
- **interface-design** prefers headless component libraries. This app uses native controls, which need none.
- **transitions-dev:** button press and menu opening were adapted to the existing tokens. The sliding tab marker was left out because tabs wrap onto several lines on phones.
- **improve-animations** plans and does not edit. Its findings are in the table below and were fixed directly, so no separate plan files were written.

If skills disagree, `.interface-design/system.md` decides.

## Audit and fixes

Scope: all eight pages at 320 to 1440px, in Thai and English during development, before commit `b75fbd7`. Evidence: source, screenshots, axe and browser tests.

| Severity | Area | Finding | Fix |
|---|---|---|---|
| HIGH | Layout | The Method page scrolled sideways by 18px at 320px, because a grid column could not shrink | `.facts` columns can shrink to zero |
| HIGH | Layout | Wide tables gave little sign that columns were hidden | Shadow on the hidden edge of `.scroll` |
| MEDIUM | Accessibility | The data notice sat outside every page landmark | Moved into the header |
| MEDIUM | Layout | Long labels ran under the bars, and the 90% line crossed values | Label space follows the longest label; values move past the line |
| MEDIUM | Motion | Link rows animated their padding, which moves the layout on every frame | Replaced with a colour change |
| LOW | Accessibility | The logo link was under 40px high | More padding |
| LOW | Motion | Buttons gave no feedback on press, and durations were typed by hand | Press effect and shared motion tokens |
| LOW | Type | Changing numbers shifted in width | Tabular figures |
| LOW | Colour | Four colours were written outside the tokens | Named as tokens |

No blocking fault is known to remain. A screen reader and a physical phone have not been tried.

## Checks

`npm run lint`, `npm run types`, `npm test` and `npm run e2e`; results are in [`docs/WEB_APP.md`](WEB_APP.md).
