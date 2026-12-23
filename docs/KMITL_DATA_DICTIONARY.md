# KMITL vehicle counts: proposed data dictionary

**Status: proposed.** No KMITL file has been received, and OPRE has not confirmed any field. Change this document to match what they can export, then change [`deeptraffic/local_data.py`](../deeptraffic/local_data.py).

One row is the number of vehicles of one type, through one gate, in one direction, during one interval.

| Field | Meaning / ความหมาย | Format | Rule |
|---|---|---|---|
| `timestamp` | Start of the interval / เวลาเริ่มต้นของช่วงที่นับ | `YYYY-MM-DD HH:MM`, Gregorian year (ค.ศ.) | Bangkok time. An offset such as `+07:00` is allowed on every row or on none |
| `gate_id` | Gate code / รหัสประตู | Text, for example `G1` | Same code for the same gate throughout |
| `direction` | Into or out of the campus / เข้าหรือออก | `in` or `out` | |
| `vehicle_type` | Vehicle type / ประเภทรถ | `motorcycle`, `car`, `pickup`, `van`, `bus`, `truck`, `ev`, `other` or `total` | Use only the types the system separates. See the notes on `ev` and `total` |
| `vehicle_count` | Vehicles counted / จำนวนรถ | Whole number, 0 or more | `0` means the system worked and no vehicle passed |
| `data_interval` | Interval length in minutes / ความยาวช่วง (นาที) | `15` or `60` | One value for the whole file |

**File:** one UTF-8 CSV with exactly these six columns. Export Excel files to CSV first.

## Notes

- **No reading is not zero.** Leave the row out when the system was down. Do not write 0.
- **Every type needs a row for every interval**, including zeros. If a type is absent and there is no `total`, the hour is treated as unknown.
- **`ev` describes the engine, not the size.** An electric car may also be counted under `car`. Until OPRE says otherwise, `ev` is left out of the sum when other types are present.
- **`total` is optional.** When it is present, it is needed for every interval, is used as the volume, and must equal the sum of the other types except `ev`.

Made-up rows that show the format only:

```csv
timestamp,gate_id,direction,vehicle_type,vehicle_count,data_interval
2026-01-05 07:00,G1,in,car,12,60
2026-01-05 07:00,G1,in,motorcycle,34,60
```

## Privacy and data minimisation

- **Collected:** counts only, as listed above.
- **Never requested or accepted:** licence plates, names, student or staff IDs, card or barrier logs for single vehicles, and CCTV images. The checker refuses a file with any extra column or extra value, and does not analyse it.
- **Small counts** can point to one person at a quiet gate at night. OPRE may merge or hide them. A hidden value must be left out, not written as 0.
- **Storage:** `data/` and `outputs/` are ignored by Git. Raw files and quality reports stay on the owner's computer.
- **Publication:** only what OPRE permits in writing, and only aggregated results.
- **Deletion:** on the date agreed with OPRE.
