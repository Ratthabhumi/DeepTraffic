# Data

The raw dataset is **not committed to Git**. Everything in `data/` except this file is ignored. Download the data yourself and verify it with the checksum below.

## Source

- **Dataset:** Metro Interstate Traffic Volume, UCI Machine Learning Repository, ID 492
- **Page:** https://archive.ics.uci.edu/dataset/492/metro+interstate+traffic+volume
- **DOI:** https://doi.org/10.24432/C5X60B
- **Content:** hourly westbound traffic volume on Interstate 94 at Minnesota DOT station 301, with weather and holiday columns

This is a US highway. It is not KMITL or Lat Krabang data.

## Download and placement

`python -m scripts.setup_app` does all of this. To do it by hand:

1. Download https://archive.ics.uci.edu/static/public/492/metro+interstate+traffic+volume.zip
2. Extract the ZIP. It contains `Metro_Interstate_Traffic_Volume.csv.gz`.
3. Decompress that file to get the CSV.
4. Place the CSV at `data/raw/Metro_Interstate_Traffic_Volume.csv`.

On Linux, macOS or Git Bash, from the repository root:

```bash
mkdir -p data/raw
curl -L -o data/raw/uci492.zip "https://archive.ics.uci.edu/static/public/492/metro+interstate+traffic+volume.zip"
unzip -o data/raw/uci492.zip -d data/raw
gunzip -f data/raw/Metro_Interstate_Traffic_Volume.csv.gz
```

## Expected file

| Property | Value |
|---|---|
| Path | `data/raw/Metro_Interstate_Traffic_Volume.csv` |
| Size | 3,237,208 bytes |
| Rows | 48,204, plus a header |
| SHA-256 (CSV) | `749c90d720360a4215bb15345526073c079ba4cc95e3fa558796d083f85fce9e` |
| SHA-256 (`.csv.gz`) | `0b3679ac15173f79c6dc6c5ef8a0798d806fa5c5d7f05c84a5fa711bd1b05f07` |

The checksums are those of the file downloaded from UCI on 2026-12-22. `scripts/audit_dataset.py` checks the CSV checksum and stops if it differs.

## License and attribution

UCI lists the dataset under [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/). Cite it as:

> Hogue, J. (2019). *Metro Interstate Traffic Volume* [Dataset]. UCI Machine Learning Repository. https://doi.org/10.24432/C5X60B
