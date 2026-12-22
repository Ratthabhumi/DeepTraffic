# Findings v1

Formative notes from two people, 22 December 2026. This is not representative user research. No quotations are published; the original Thai records are private.

| Participant | Interview | Prototype test |
|---|---|---|
| P1, the project owner | Done | Done, on the first version (commit df88824) |
| P2, not involved in building it | Done | Done, through the shared link. The build served there was commit 7f38631 |

References: I = interview question, T = prototype task. P1 gave one answer to I6 and I7 together. Two P2 answers (I2, I3) are cut off at the end in the source.

## What participants said

| Finding | Source |
|---|---|
| Traffic decisions are about when to leave and which route to take. | P1 I2, I3; P2 I2, I3 |
| One hour of notice would still allow a change. | P1 I3; P2 I3 |
| Both use Google Maps and find something missing in it. | P1 I4; P2 I4 |
| Both have had a trip take longer than an app said. | P1 I5; P2 I5 |
| Vehicles per hour can help. P1 wants it compared with normal. P2 also wants travel time and density. | P1 I6/I7; P2 I7 |
| P2 wants to know how fresh and how accurate the information is. | P2 I6 |
| The first version was hard to read and did not show whether traffic was above normal. | P1 T1, closing |
| The prediction interval was not understood. | P1 T2 |
| The reason for a missing forecast was understood. | P1 T4 |
| The page was recognised as US data, not usable for Lat Krabang. | P1 T5 |

## P2 prototype test

P2's answers were relayed by the owner in writing. Nobody recorded how the session was run, or whether help was given. The task list used came from an older guide whose shortcut buttons no longer exist in the tested build, so how P2 did tasks 3 and 4 is unknown.

| Task | Result | Note |
|---|---|---|
| T1 What the page shows | Understood | Expected vehicle numbers for a chosen time |
| T2 What the range means | Understood | Knew the real number can fall outside |
| T3 Which time needs more allowance for its traffic | Partly | Used the width of the range, but not relative to the number of vehicles |
| T4 Why there is no number | Understood | Data missing, and the system does not guess |
| T5 Usable for Lat Krabang tomorrow | Understood | Old US data, not live |
| Closing questions | No answer supplied | |

On the default day, the allowance is about 8% of the forecast at 08:00 and 33% at 22:00. Both participants chose the morning.

## What the researcher inferred

- A number needs a reference before it means anything. (P1 I6/I7, T1)
- P1 compared volumes, not relative uncertainty, when asked which period needs more allowance. The interval must show its size relative to the forecast. (P1 T3)
- Neither person's main decision can be made with this prototype. It has no travel times, routes or local data. (P1 I2, T5; P2 I6, I7)

## Not known

- Whether anyone understands the current page. The tested build came before the two-column layout and the CO₂e calculator.
- What confused P2 most, and what would make P2 trust the number.
- Whether the interval changes a real decision.
