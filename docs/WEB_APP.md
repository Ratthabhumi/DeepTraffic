# Browser app

`web/` is the product: eight pages in Thai and English that run the tested models in the reader's browser. The Streamlit app (`app.py`) still works and is unchanged.

**Status on 23 December 2026: READY WITH MINOR LIMITATIONS, live at <https://deeptraffic.vercel.app>.** The owner approved publishing.

## Why a second front end

Streamlit controls its own layout, so it could not reach the requested design or work well on phones. It also needs a server that sleeps when idle and about 1,130 MB of memory during setup. The new app is a folder of static files. Nothing runs on a server, no visitor data leaves the browser, and there is no build step.

## Pages

| Page | What it does |
|---|---|
| Overview | A real day the reader can drag through, a map of every hit and miss, model errors |
| Forecast | Any hour of the I-94 test year, four models, reveal, changed inputs, a table |
| Near KMITL | Average speed one day ahead for October to December 2025 from a neural network, XGBoost or a plain average, with four separate kinds of uncertainty |
| Models | Error, coverage and range width, overall and by condition |
| Uncertainty | Where ranges held and failed |
| Patterns | Weekly rhythm and unusual days, 2012 to 2018 |
| CO₂e | A scenario calculator that never uses a forecast |
| Method | Data split, network, limits, and a button that reruns the whole test |

## Where the numbers come from

| File in `web/data/` | Source | Check |
|---|---|---|
| `models.json` | The fitted models in `models/models.pkl` | The export stops unless they reproduce `results/test.json` |
| `evidence.json` | `results/`, `configs/frozen.json` | A test compares it with the committed files |
| `volume.bin` | UCI I-94 hourly counts, CC BY 4.0 | SHA-256 of the source file |
| `local.json` | `results/local_speed/` from PR 4 (commit c96cfe9), iTIC, CC BY 4.0 | A test recomputes error, coverage and range width for every method |

- **I-94:** the browser matches all 8,665 published forecasts and ranges for all four models, to the one decimal in the file.
- **KMITL area:** the browser runs the saved network and reaches its published scores: test MAE 2.91 km/h, 90.4% coverage, ±6.07 km/h. The largest difference from any published forecast is 0.005 km/h, which is rounding. It also fits the weekday-hour average itself (3.17 km/h). XGBoost forecasts are copied from the trial, because its trees were not saved.
- `volume.bin` puts observed I-94 counts in Git for the first time. The licence allows it and the page needs them.
- `local.json` holds the hour, mean speed and number of vehicles. It has no GPS point and no vehicle ID.

**The accepted model file.** Retraining gives slightly different models (FCNN test MAE 151.3 on Linux instead of 152.0), so the export accepts one file only: `models/models.pkl`, 2,069,168 bytes, SHA-256 `a2b7a1c11e0c998ea14bcc3e9cfed9c8194b7fdeec5759761ee44e6fd5b3174a`. It is on the owner's computer and not in Git. The weights and trees the app needs are in `web/data/models.json`, so running the site does not depend on it. **Keep a backup:** without it the export cannot be repeated.

- [`configs/web_artifacts.json`](../configs/web_artifacts.json) holds the hashes of the model file and the four exported files.
- `scripts/export_site.py` stops if the model file is missing, is a different file, or does not reproduce `results/test.json`.
- `npm test` fails if an exported file changes.
- Checked on 23 December 2026: the original file reproduced the test results, and a fresh export matched all four published files byte for byte.

```bash
python -m scripts.export_site
python -m scripts.export_local    # add --source DIR until PR 4 is merged
```

## Run and check

```bash
python -m http.server 8123 --bind 127.0.0.1 --directory web   # open http://127.0.0.1:8123
npm ci && npx playwright install chromium
npm run lint && npm run types && npm test && npm run e2e
SITE_URL=https://example.org/ npm run e2e                     # check a published copy
```

| Check, 23 December 2026, Linux | Result |
|---|---|
| Python tests | 74 passed |
| `deeptraffic.evaluate --verify` | Test results reproduced |
| Lint and types | No errors |
| Engine and file tests | 12 passed |
| Browser tests in Chromium | 30 passed |
| Smoke test in Firefox 153 and WebKitGTK 2.52: every page, both languages, two widths, main KMITL and I-94 steps | No failures |
| Sideways scrolling at 320, 375, 768, 1024 and 1440px, both languages | None on any page |
| axe accessibility rules, all pages, both languages | No violations |
| Full test rerun in the browser (34,660 forecasts) | Under a second on the test machine |
| First view on a simulated slow phone (1.6 Mbit/s, processor slowed 4 times) | 4.2 s, layout shift 0.005 |

## Publish

The site runs on Vercel, project `deeptraffic`, root directory `web`, no build command. It was published from this branch (commit `762de27`). The 29 browser tests of that version passed on the live address, and every file matched the repository.

GitHub Pages is a fallback: merge to `main`, set **Settings → Pages → Source** to **GitHub Actions**, then run the "Web app" workflow by hand with **publish** ticked.

After publishing again, run the browser tests with `SITE_URL` and open the page on a real phone.

## Privacy and licences

- `volume.bin`: hourly totals from a public sensor. UCI, CC BY 4.0.
- `local.json`: hour, mean speed, number of vehicles, scores and network weights. No position, vehicle ID or road. Hours with fewer than 5 vehicles have no speed. iTIC, CC BY 4.0.
- The page sets no cookie and sends nothing about the visitor. It stores the chosen language in the browser.
- Fonts: SIL Open Font License, texts in `web/fonts/`. The source code is all rights reserved, see [`LICENSE`](../LICENSE).

## Limits

- Both studies replay the past. Nothing is live.
- KMITL area: the network beats the weekday-hour average by 8.0%, but a one-line rule that follows the last 7 days scores the same 2.91 km/h. The page says so. The period was explored before scoring, so a clean test needs 2026 data.
- KMITL area: speeds cover moving tracked vehicles only and read about 4.4 km/h high. The 90% range held 81.2% in hours with 5 to 9 vehicles. The page warns at hours of the day when that is common, before the hour is revealed.
- Nobody has tested this app yet. The usability sessions in [`user_validation.md`](user_validation.md) are still pending.
- Safari itself, a screen reader and a physical phone have not been tried. WebKitGTK shares an engine with Safari but is not Safari.
