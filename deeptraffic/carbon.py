"""Scenario CO2e from vehicle counts, an assumed distance and Thai factors.

    kg CO2e = vehicles x km per vehicle x g CO2e per km / 1000

This is arithmetic on assumptions, not a measurement. It is kept apart from the
forecast on purpose: the forecast counts vehicles on a US highway, and these
factors describe the Thai fleet. Source and limits: docs/carbon_method.md.
"""

import math

# Running (hot, tailpipe) emissions in g/km: CO2, CH4, N2O. Table 3 of
# Thanatrakolsri & Sirithian (2025), Clean Technol. 7(3), 60, base year 2018.
# The paper gives no N2O factor for motorcycles, so it is counted as zero.
FACTORS = {
    "motorcycle": (43.2838, 1.0562, 0.0),
    "car": (309.4691, 0.5189, 0.0146),
    "pickup": (234.5232, 0.1220, 0.0116),
    "bus": (707.3013, 0.4077, 0.0217),
}
GWP = (1, 28, 265)  # 100-year values from IPCC AR5, as used in the paper
SOURCE = "https://doi.org/10.3390/cleantechnol7030060"

# Assumptions, not data. The user can change the counts and the base distance.
DEFAULT_COUNTS = {"motorcycle": 500, "car": 400, "pickup": 90, "bus": 10}
DEFAULT_KM = 2.0
SPREAD = {"low": 0.5, "base": 1.0, "high": 1.5}  # multiplies the base distance


def grams_per_km(kind):
    return sum(g * w for g, w in zip(FACTORS[kind], GWP))


def scenario(counts, km):
    """kg CO2e by vehicle type for the low, base and high distance."""
    unknown = set(counts) - set(FACTORS)
    if unknown:
        raise ValueError(f"no emission factor for {sorted(unknown)}")
    if any(not math.isfinite(v) or v < 0 for v in [km, *counts.values()]):
        raise ValueError("counts and distance must be finite and not negative")
    return {name: {kind: n * km * k * grams_per_km(kind) / 1000 for kind, n in counts.items()}
            for name, k in SPREAD.items()}
