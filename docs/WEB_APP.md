# Browser app

`web/` is the product: eight pages in Thai and English that run the tested models in the reader's browser. The Streamlit app (`app.py`) still works and is unchanged.

**Status on 23 December 2026: READY WITH MINOR LIMITATIONS, not published.** Publishing needs the owner's approval.

## Why a second front end

Streamlit controls its own layout, so it could not reach the requested design or work well on phones. It also needs a server that sleeps when idle and about 1,130 MB of memory during setup. The new app is a folder of static files. Nothing runs on a server, no visitor data leaves the browser, and there is no build step.

## Pages

| Page | What it does |
|---|---|
| Overview | A real day the reader can drag through, a map of every hit and miss, model errors |
| Forecast | Any hour of the I-94 test year, four models, reveal, changed inputs, a table |
| Near KMITL | Average speed one day ahead for October to December 2025, with four separate kinds of uncertainty |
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
| `local.json` | `results/local_speed/` from PR 4, iTIC, CC BY 4.0 | A test recomputes error, coverage and range width |

- **I-94:** the browser matches all 8,665 published forecasts and ranges for all four models, to the one decimal in the file.
- **KMITL area:** the browser fits the weekday-hour average itself and reaches the published test MAE of 3.17 km/h, 89.1% coverage and ±6.29 km/h.
- `volume.bin` puts observed I-94 counts in Git for the first time. The licence allows it and the page needs them.
- `local.json` holds the hour, mean speed and number of vehicles. It has no GPS point and no vehicle ID.

**Exact models matter.** Retraining on Linux gives slightly different models (FCNN test MAE 151.3 instead of 152.0). Export only from the original `models.pkl`, which exists on the owner's computer and is not in Git.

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
| Python tests | 69 passed, plus 2 new ones for the export |
| `deeptraffic.evaluate --verify` | Test results reproduced |
| Lint and types | No errors |
| Engine tests | 10 passed |
| Browser tests in Chromium | 29 passed from a clean clone |
| Sideways scrolling at 320, 375, 768, 1024 and 1440px, both languages | None on any page |
| axe accessibility rules, all pages, both languages | No violations |
| Full test rerun in the browser (34,660 forecasts) | Under a second on the test machine |
| First view on a simulated slow phone (1.6 Mbit/s, processor slowed 4 times) | 4.2 s, layout shift 0.005 |

## Publish

Nothing has been published. Two routes are ready.

1. **Vercel.** Create a project from this repository with root directory `web` and no build command. It can publish this branch before anything is merged.
2. **GitHub Pages.** Merge to `main`, set **Settings → Pages → Source** to **GitHub Actions**, then run the "Web app" workflow by hand with **publish** ticked. It never publishes on its own.

Afterwards run the browser tests with `SITE_URL` and open the page on a real phone.

## Limits

- Both studies replay the past. Nothing is live.
- No trained model has been scored on the KMITL-area data yet, so that page shows simple methods only.
- Nobody has tested this app yet. The usability sessions in [`user_validation.md`](user_validation.md) are still pending.
- Checked in Chromium only. Safari, Firefox, a screen reader and a physical phone have not been tried.
