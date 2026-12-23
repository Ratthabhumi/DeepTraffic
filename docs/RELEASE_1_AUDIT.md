# Release 1 audit

Audit date: 22 December 2026. Scope: [PR 1](https://github.com/Ratthabhumi/DeepTraffic/pull/1), all changes since `main`.

**Merge recommendation: CONDITIONAL GO.** No critical issue is open. Release 1 is a benchmark demo on US data. It is not a KMITL system, and nobody has tested the current page.

## What was checked

| Area | Result | Evidence |
|---|---|---|
| Clean install, Windows, Python 3.12 | Pass | Commit 5a30a2d cloned from GitHub into a new environment: install 10 min on a slow connection, download and training 2 min, 37 tests passed |
| Tests after the changes below | Pass | 69 tests passed in the clean environment: the 37 above, 1 for a failed first start and 31 for the KMITL file checker. A second reviewer (AI) found 7 defects in new code, all fixed |
| Test results reproduce | Pass | `python -m deeptraffic.evaluate --verify` in the clean clone |
| First start without data or models | Pass | The app set itself up and showed a forecast in 103 seconds, in Chromium |
| Main workflow | Pass | Forecast, range, comparison, CO₂e scenario and US-data notice shown. No sideways scroll at 375 px |
| Dependencies | Pass | All direct dependencies pinned, `pip check` clean. Indirect ones are not pinned |
| Secrets and personal data | Pass | Pattern search over the full Git history found no keys, tokens or passwords. The only contact details are OPRE's public office address and GitHub no-reply addresses. No dedicated scanner was used |
| Dataset licence | Pass | CC BY 4.0, credited in the README and the app. Raw data is not in Git |
| Leakage and model choice | Pass | Later periods are dropped at load time. The FCNN was fixed before the test was opened and stays |
| CO₂e factors | Pass | Compared again with Table 3 of the paper: all values, units (g/km) and warming potentials match |
| CO₂e method | Pass | Vehicles × km × g/km ÷ 1000. The boundary is exhaust only (tank to wheel, by our reading; the paper says "tailpipe"). The forecast is never an input |

## Issues found

| Severity | Issue | Status |
|---|---|---|
| Critical | None | |
| High | The app could not start on a host without a build step: it asked visitors to read the README | Fixed: it sets itself up on first start |
| Medium | A plain install on Linux would download several GB of GPU packages | Fixed in `requirements.txt`; checked by resolving versions, not by installing |
| Medium | `.streamlit/config.toml` pinned the app to `localhost`, which could make a host unreachable | Fixed: moved to the local run command |
| Low | Training started four processes when two do the work | Fixed, to save memory; the models are unchanged |
| Low | The next user test did not ask about the 90% figure or relative uncertainty, and reused the codes P1 and P2 | Fixed in `user_validation.md` |
| Low | FCNN errors lean one way at some hours | Reported below and in the README. Not corrected, because the test year is used |
| Owner | The repository is public without a licence for its code, so others have no permission to reuse it | Open: choose one, for example MIT, or leave it |

## Model evidence not reported before

Computed from the committed test forecasts and the dataset. For information only; it changes no setting.

| | FCNN | XGBoost |
|---|---|---|
| Mean error (forecast minus actual) | −24 | −7 |
| Largest hourly lean, too high | +182 at 06:00 | +88 at 06:00 |
| Largest hourly lean, too low | −124 at 23:00 | −105 at 23:00 |
| Error correlation after 1, 24 and 168 hours | 0.06, 0.13, 0.17 | 0.09, 0.05, 0.06 |
| Actual above / below the range (5% each expected) | 6.0% / 3.7% | 4.4% / 3.9% |

The FCNN tends to forecast too low, so real traffic leaves its range more often at the top. Coverage by month, hour, day type and holiday is in [`results/test.json`](../results/test.json). MAPE is left out because volume can be zero.

## Not checked

- Linux and macOS. The Docker engine on the test computer did not respond.
- A physical phone, and any public host.
- Whether people understand the current page.

## Owner approvals needed

1. Mark PR 1 ready and merge it.
2. Publish the demo ([recommendation](DEPLOYMENT_RECOMMENDATION.md)).
3. Send the OPRE request ([draft](OPRE_DATA_REQUEST_DRAFT.md)).
4. Choose a code licence, or decide against one.
