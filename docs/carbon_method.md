# CO₂e scenario: method and sources

The app has a small calculator that turns vehicle counts and an assumed distance into a **scenario estimate** of CO₂e. It is not a measurement and says nothing about actual KMITL emissions.

## Formula

`kg CO₂e = vehicles × km per vehicle × g CO₂e per km ÷ 1000`

A count is never multiplied by an emission factor without a distance. The calculation is in [`deeptraffic/carbon.py`](../deeptraffic/carbon.py).

## Emission factors

Running emissions in g/km, from Table 3 of Thanatrakolsri, P. and Sirithian, D. (2025), *Toward Low-Carbon Mobility: Greenhouse Gas Emissions and Reduction Opportunities in Thailand's Road Transport Sector*, Clean Technologies 7(3), 60, https://doi.org/10.3390/cleantechnol7030060 (CC BY). Read from the published table on 22 December 2026.

| Vehicle | CO₂ | CH₄ | N₂O | CO₂e |
|---|---|---|---|---|
| Motorcycle | 43.2838 | 1.0562 | not given, counted as 0 | 72.9 |
| Passenger car | 309.4691 | 0.5189 | 0.0146 | 327.9 |
| Pickup | 234.5232 | 0.1220 | 0.0116 | 241.0 |
| Bus | 707.3013 | 0.4077 | 0.0217 | 724.5 |

CO₂e is our sum, using the paper's 100-year AR5 values: CO₂ 1, CH₄ 28, N₂O 265.

- **Boundary:** exhaust while driving. Engine starts, fuel production and vehicle manufacture are excluded.
- **Basis:** the IVE model with Thai test data, base year 2018, at average speeds of 23 to 35 km/h.

## Why not the official TGO tables

Both current TGO documents were opened and checked on 22 December 2026.

| TGO document | What it has | Why it was not used |
|---|---|---|
| CFP factors, July 2569 (updated 2 October 2569) | Per-km factors for trucks | No passenger car or motorcycle factor |
| CFO factors, updated February 2569 | Per-litre factors, for example diesel 2.7403 and gasoline 2.2373 to 2.2703 kg CO₂e/L for on-road vehicles | Needs litres of fuel, which this project does not have |

Fuel records, or a sourced fuel economy for each vehicle type, would make the TGO per-litre factors usable.

## Assumptions

- **Starting counts** (500 motorcycles, 400 cars, 90 pickups, 10 buses) are made up. They are not a survey of any road.
- **Starting distance** is 2 km per vehicle. Low and High use half and 1.5 times the entered distance, so the default covers 1 to 3 km. They are not a confidence interval.
- **The largest known uncertainty is not in that range.** The paper cites an earlier Thai study with 153.8 g CO₂/km for passenger cars, about half its own value.

## Why it is separate from the forecast

The forecast counts vehicles on a US highway, without vehicle types. The factors describe the Thai fleet. Multiplying them would describe no real place.

## What can be claimed

- **Yes:** "Under these stated assumptions, this many vehicles would emit about this much while driving."
- **No:** measured emissions, KMITL's emissions, or a reduction achieved by using this app.
