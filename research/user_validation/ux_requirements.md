# UX requirements v1

Product decisions made from [`findings_v1.md`](findings_v1.md). They are design choices, not participant statements, and have not been tested with a new user.

| Problem | Source | Decision |
|---|---|---|
| Cannot tell whether traffic is above normal | P1 I6/I7, T1 | Compare the forecast with the training-period median for the same hour and day type, in vehicles and percent |
| Interval not understood | P1 T2 | Draw it as a range with the forecast inside, plus one plain sentence |
| Relative uncertainty not noticed | P1 T3 | Start the range axis at zero and state the ± size in vehicles and percent |
| Page hard to read | P1 T1, closing | One question per section; model metrics move into a closed section |
| Too many clicks to explore a day | Owner's design request | Hour slider with four shortcuts |
| Accuracy matters for trust | P2 I6 | Show measured past coverage for the selected hour, and warn where it was weak |
| US limitation was understood | P1 T5 | Keep the notice at the top |
| Missing data was understood | P1 T4 | Keep the unavailable state; never fill in a value |
| Narrow column and long scroll on desktop | Owner's review of the redesign | Two columns up to 1,160 px: time and comparison on the left, forecast and day chart on the right |
| Too many numbers before the main point | Owner's review of the redesign | Show forecast, range and comparison only; hourly coverage, method and model results move into closed sections |

**Why the median, when P1 suggested a mean:** a few unusual days, such as storms or closures, move a mean more than a median. The interface calls it the normal value.

**Out of scope:** live data, maps, cameras, routes, travel time and carbon. Travel time (P2 I7) is a real need this dataset cannot meet.
