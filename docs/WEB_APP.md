# Browser app

`web/` is the product: thirteen pages in Thai and English that run the tested models in the reader's browser. The Streamlit app (`app.py`) still works and is unchanged.

**Status on 25 December 2026: READY WITH MINOR LIMITATIONS, live at <https://deeptraffic.vercel.app>.** The live version was built from `main` at commit `508ee1e`, the merge of PR 13. All 44 browser tests passed on the live address, including a prediction from both networks and a vehicle count, and every file in `web/` matched `main`. No physical phone was used. To go back, promote deployment `dpl_CrQXADBsTtSKJCnHTLH6jjbb25bm` (PR 11) in Vercel.

## Why a second front end

Streamlit controls its own layout, so it could not reach the requested design or work well on phones. It also needs a server that sleeps when idle and about 1,130 MB of memory during setup. The new app is a folder of static files. Nothing runs on a server, no visitor data leaves the browser, and the only build step downloads files that are not in Git.

## Pages

| Page | What it does |
|---|---|
| Overview | What the site does, three ways to start, example pictures, a real day to drag through, test scores, and the place, period and unit of every analysis |
| Classify a picture | Upload a picture or take an example, choose ResNet50 or EfficientNet-B0, and see the class, the confidence and all three shares. A separate detector can then count and mark the vehicles |
| Two CNNs | Test scores, confusion matrices, learning curves, cost, dataset and limits of the two image networks |
| I-94 counts | Weekly rhythm and unusual days, 2012 to 2018 |
| KMITL counts | Bangkok's one-day junction counts within 5 km of the campus, by period and type, with the speed of the area on the same day and a link to that day's forecast |
| KMITL speeds | Average speed by weekday and hour in 2024 and 2025, and how much was recorded |
| I-94, next hour | Any hour of the I-94 test year, four models, reveal, changed inputs, a table |
| KMITL, next day | Average speed one day ahead for October to December 2025 from a neural network, XGBoost or a plain average, with four separate kinds of uncertainty, and why there is no hourly forecast |
| What to trust | Source, place, period, unit, test and limits of all six analyses, and which may be compared |
| I-94 models | Error, coverage and range width, overall and by condition |
| I-94 uncertainty | Where ranges held and failed |
| I-94 method | Data split, network, limits, and a button that reruns the whole test |
| CO₂e scenario | A scenario calculator that never uses a forecast |

## One description for every result

The engines stay separate. What they share is how a result is introduced, in `web/js/context.js`: kind of result, source, place, time, measure and unit, method, result, uncertainty, evidence and limits. The values come from the published data files. A fact that is not known, such as the place of an uploaded picture, is empty and the page says so.

`comparable()` lets two results stand side by side only for the same place, the same measure and overlapping dates. Links between analyses show its answer. `web/js/pages.js` holds the menu, the source line and the next steps of every page.

The chosen hour is kept in the address and for the visit. A chosen picture and its answers stay in memory until the page is refreshed or closed, and are never stored or sent.

## Where the numbers come from

| File in `web/data/` | Source | Check |
|---|---|---|
| `models.json` | The fitted models in `models/models.pkl` | The export stops unless they reproduce `results/test.json` |
| `evidence.json` | `results/`, `configs/frozen.json` | A test compares it with the committed files |
| `volume.bin` | UCI I-94 hourly counts, CC BY 4.0 | SHA-256 of the source file |
| `local.json` | `results/local_speed/` from PR 4 (commit c96cfe9), iTIC, CC BY 4.0 | A test recomputes error, coverage and range width for every method |
| `counts.json` | `results/local_counts/near_kmitl.csv`, Bangkok's Traffic and Transportation Department | A test repeats the export. Every row adds up to its published total |
| `counter.json` | `results/scene/browser_counter.json`, written by `scripts/scene/browser_count.py` | A test compares it with the committed file and the pinned model |
| `scene.json` | `results/scene/` and the exported image networks | The export reruns all 1,255 test pictures. A test recomputes the scores from the confusion matrices |

- **I-94:** the browser matches all 8,665 published forecasts and ranges for all four models, to the one decimal in the file.
- **KMITL area:** the browser runs the saved network and reaches its published scores: test MAE 2.91 km/h, 90.4% coverage, ±6.07 km/h. The largest difference from any published forecast is 0.005 km/h, which is rounding. It also fits the weekday-hour average itself (3.17 km/h). XGBoost forecasts are copied from the trial, because its trees were not saved.
- `volume.bin` puts observed I-94 counts in Git for the first time. The licence allows it and the page needs them.
- `local.json` holds the hour, mean speed and number of vehicles. It has no GPS point and no vehicle ID.

**The accepted model file.** Retraining gives slightly different models (FCNN test MAE 151.3 on Linux instead of 152.0), so the export accepts one file only: `models/models.pkl`, 2,069,168 bytes, SHA-256 `a2b7a1c11e0c998ea14bcc3e9cfed9c8194b7fdeec5759761ee44e6fd5b3174a`. It is on the owner's computer and not in Git. The weights and trees the app needs are in `web/data/models.json`, so running the site does not depend on it. **Keep a backup:** without it the export cannot be repeated.

- [`configs/web_artifacts.json`](../configs/web_artifacts.json) holds the hashes of the model file and the exported files.
- `scripts/export_site.py` stops if the model file is missing, is a different file, or does not reproduce `results/test.json`.
- `npm test` fails if an exported file changes.
- Checked on 23 December 2026: the original file reproduced the test results, and a fresh export matched all four published files byte for byte.

```bash
python -m scripts.export_site
python -m scripts.export_local
python -m scripts.export_counts
```

## Image classifier

- `web/js/scene.js` prepares the picture exactly as the training code does (a test compares it with Pillow), and `web/js/scene-worker.js` runs ONNX Runtime Web 1.31.1 in a worker. The picture is never sent anywhere; a browser test fails if any request other than GET is made.
- Accepted files: JPG, PNG or WebP, up to 10 MB, at least 64 pixels on each side.
- **Counting:** `web/js/count.js` and `web/js/count-worker.js` run D-FINE small (Apache 2.0, unchanged) on the whole picture and four overlapping quarters. It is a different and smaller method than the Python counter in `scripts/scene/count.py`, so it has its own score. The count belongs to one picture. Nothing passes it to a forecast.
- **Files outside Git:** the two networks (47.2 and 8.6 MB), the detector (41.5 MB, from a fixed Hugging Face revision) and ONNX Runtime (14.9 MB). `npm run assets` downloads them and checks each SHA-256 in [`configs/scene_web.json`](../configs/scene_web.json). The networks are assets of the GitHub release `scene-models-v1`.
- A network is downloaded only when somebody presses Predict with it.
- Report: [`docs/scene/REPORT.md`](scene/REPORT.md). Dataset and licences: [`docs/scene/DATASET.md`](scene/DATASET.md).

## Run and check

```bash
npm ci && npm run assets
python -m http.server 8123 --bind 127.0.0.1 --directory web   # open http://127.0.0.1:8123
npx playwright install chromium
npm run lint && npm run types && npm test && npm run e2e
SITE_URL=https://example.org/ npm run e2e                     # check a published copy
```

| Check, 25 December 2026, Windows, with the KMITL counts and picture counting | Result |
|---|---|
| Python tests | 203 passed |
| Lint and types | No errors |
| Engine, file, counting and shared-context tests | 30 passed |
| Browser tests in Chromium, including sideways scrolling and axe on all thirteen pages and one count in the browser | 44 passed, locally and on the live site |

| Check, 24 December 2026, Windows, with the image classifier | Result |
|---|---|
| Python tests | 121 passed |
| `deeptraffic.evaluate --verify` and `scripts.scene.evaluate --verify` | Both reproduced |
| Lint and types | No errors |
| Engine, file and shared-context tests | 24 passed |
| Browser tests in Chromium, including sideways scrolling and axe on all twelve pages, moving between pages, and refresh | 42 passed, locally and on the live site |
| The same browser tests in Chromium, Firefox and WebKit on GitHub | Passed |

| Check before the classifier, 23 December 2026, Linux | Result |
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

The site runs on Vercel, project `deeptraffic`, root directory `web`. [`web/vercel.json`](../web/vercel.json) sets one build step, which downloads the files that are not in Git. If a hash is wrong the build fails and the old version stays online.

GitHub Pages is a fallback: merge to `main`, set **Settings → Pages → Source** to **GitHub Actions**, then run the "Web app" workflow by hand with **publish** ticked.

Merging to `main` does not publish by itself: start a production deployment of `main` in Vercel.

### Live camera numbers

The numbers do not need a deployment. Four programs run on one computer:

```powershell
python -m scripts.live.camera_flow --hours 14
python -m scripts.live.camera_flow --hours 14 --backup
python -m scripts.live.camera_flow --hours 14 --min-buri
python -m scripts.live.next_hour --watch --publish
```

The last one replaces the single commit on the `live-data` branch about every 5 minutes, and the page reads that file. If the file, or the last video of the chosen camera, is older than 20 minutes the page says it is not live. To take the page's numbers down, stop them and delete the branch.

After publishing again, run the browser tests with `SITE_URL` and open the page on a real phone.

## Privacy and licences

- `volume.bin`: hourly totals from a public sensor. UCI, CC BY 4.0.
- `local.json`: hour, mean speed, number of vehicles, scores and network weights. No position, vehicle ID or road. Hours with fewer than 5 vehicles have no speed. iTIC, CC BY 4.0.
- `counts.json`: city totals for one road and one day, no person or vehicle. The portal states no licence. The project owner said on 25 December 2026 that the data may be used.
- `live.json` on the `live-data` branch: hourly totals and forecasts, no picture, person or number plate. Only the Live camera page asks GitHub for it, and GitHub then sees the visitor's address as any website does.
- The page sets no cookie and otherwise sends nothing about the visitor. It stores the chosen language in the browser.
- Fonts: SIL Open Font License, texts in `web/fonts/`. The source code is all rights reserved, see [`LICENSE`](../LICENSE).

## Limits

- Only the Live camera page is live. The highway and KMITL-area studies replay the past.
- Live camera: one direction of one highway about 6 km from KMITL. Clear video arrives for only about 2 to 5% of the time, so each hour is an estimate. Its accuracy is not measured, night is untested, and the forecast is the hour before, not a trained model.
- Backup camera PER-16-012 (Highway 3, Samut Prakan, about 27 km from KMITL): collected with `camera_flow --backup` into its own folder since 31 December 2026, because the server of PER-3-016 kept going down. It is another road, so the Live camera page shows it as a separate choice, with its own hours, forecasts and score, and its numbers never join those of PER-3-016. The page opens on the first camera that is counting now. At night it found about 70% of 14 vehicles counted by eye, on the same short sample its limit was chosen on. By day, on 1 January 2027 from 09:00 to 09:05 (33 pieces, 325 s, every frame, settings fixed beforehand), it counted 64.8 of 68 cars and trucks (95%) and 4.8 of 18 motorcycles (27%), together 69.5 of 86 (81%). One person counted by eye on one short morning sample, so other hours and weather are not covered. Reading only 1.5 s of each piece gave the same rate on average (763 against 770 an hour), but a single five-minute stretch swings widely.
- Min Buri camera PER-9-027 (Highway 304 km 41+180, the side marked IN, about 9 km from KMITL): collected with `camera_flow --min-buri` into its own folder since 2 January 2027 and shown as a third choice, never joined to the others. Only the newest piece is read, about every 20 seconds or more, because the cameras share one processor. On 2 January 2027 from 09:11 to 09:19 (24 pieces, 35 s read, settings fixed beforehand) it counted 153 line crossings against about 161.5 by eye (95%). Cars, buses and trucks gave 131 against 125.5 and motorcycles 22 against 36 (61%). One reviewer compared the first and last picture of each piece, so borderline crossings are approximate. It is a very small sample: night and rain are not covered, and its stream was down for at least 12 hours before this.
- KMITL area: the network beats the weekday-hour average by 8.0%, but a one-line rule that follows the last 7 days scores the same 2.91 km/h. The page says so. The period was explored before scoring, so a clean test needs 2026 data.
- KMITL area: speeds cover moving tracked vehicles only and read about 4.4 km/h high. The 90% range held 81.2% in hours with 5 to 9 vehicles. The page warns at hours of the day when that is common, before the hour is revealed.
- City counts: single days, 07:00 to 19:00, no motorcycles. They are shown beside the speeds and are no input of any forecast.
- Counting in a picture: scored on Singapore pictures by one person. Its accuracy on Thai roads is not measured.
- Nobody has tested this app yet. The usability sessions in [`user_validation.md`](user_validation.md) are still pending.
- Safari itself, a screen reader and a physical phone have not been tried. WebKitGTK shares an engine with Safari but is not Safari.
