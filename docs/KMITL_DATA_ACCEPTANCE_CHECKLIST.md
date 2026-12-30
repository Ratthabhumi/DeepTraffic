# KMITL data acceptance checklist

Use this when a file arrives, first on the sample and then on the full export. **No local model work starts until every box in parts 1 to 3 is ticked.** Nothing has been received yet, so every box is open.

## 1. Permission (from OPRE, in writing)

- [ ] Use for this project is allowed, and the permitted purpose is written down.
- [ ] Storage place, retention period and deletion date are agreed.
- [ ] It is clear which results may be published, and whether the raw data may be. Assume not.
- [ ] Any agreement or ethics step the university asks for is finished.

## 2. Meaning (answers only OPRE can give)

- [ ] Counting method, and how vehicle types are decided.
- [ ] Whether `ev` repeats vehicles already counted as another type.
- [ ] Whether 0 can also mean "no reading".
- [ ] Dates of downtime, and of any change to gates, sensors or counting rules.

## 3. Automatic checks

```bash
python -m deeptraffic.local_data data/raw/FILE.csv --report outputs/kmitl_quality.md
```

- [ ] The result is PASS, or REVIEW with a written explanation for each warning.

| Check | Result if it fails |
|---|---|
| A column that is not in the dictionary, or a row with too many or too few values | Refused, not analysed |
| Timestamp format, Buddhist-era years, mixed UTC offsets, times off the interval grid | Fail |
| Exact duplicates, or the same key with a different count | Fail |
| Empty, negative, fractional or non-numeric counts | Fail |
| Unknown direction or vehicle type, mixed or daily interval | Fail |
| `total` differs from the sum of its types | Fail |
| One-way gates, types that differ between gates, types missing in some intervals | Review |
| More than 5% of hours missing or incomplete | Review |
| 3 or more daytime hours of zeros (06:00 to 22:00), a sign of downtime | Review |
| 4 or more hours identical to the day before, a sign of filled values | Review |
| More than 5,000 vehicles in an hour through one gate in one direction | Review |
| Under 90 days, or under 2,000 hours with a full set of inputs | Review |

The numbers in the last five rows of the table are screening choices made before any KMITL data was seen. Set them again after talking to OPRE. The checker never repairs or fills a value. An hour with a missing quarter becomes unknown, and so does one with a missing type when there is no `total`. All gates are measured over the period of the whole file, so a gate that starts late shows missing hours.

## 4. Before the first local model

- [ ] Replace the US federal holidays in `deeptraffic/features.py` with Thai public holidays and the KMITL academic calendar.
- [ ] Fix the time-ordered split before looking at any result. The report proposes 55% train, 15% validation, 15% calibration and 15% test.
- [ ] Check that calibration has enough hours for each interval group. Groups under 20 fall back to one shared width, and 15% of six months has only about 8 weekend days.
- [ ] Compare historical average, same hour last week, XGBoost and FCNN from scratch. Do not reuse the I-94 weights, settings or scores.
- [ ] Report MAE, RMSE, coverage and width overall and by hour, day type and month. State that under one year of data cannot show a yearly season.
