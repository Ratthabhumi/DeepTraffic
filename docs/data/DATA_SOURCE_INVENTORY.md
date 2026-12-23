# Data source inventory

Checked on 2026-12-22, updated on 2026-12-23. "Inspected" means the actual file was opened and measured. Figures are in [DATASET_QUALITY_REPORT.md](DATASET_QUALITY_REPORT.md), the choice is in [DATASET_RECOMMENDATION.md](DATASET_RECOMMENDATION.md), and hashes and exact URLs are in [DATA_ACQUISITION_MANIFEST.json](DATA_ACQUISITION_MANIFEST.json).

## Access and status

| Source | What it measures | Access | Licence as stated by the source | Status here |
|---|---|---|---|---|
| [iTIC probe archive](https://itic.longdo.com/opendata/probe-data/) | GPS points: position, speed, heading (vehicles that carry a tracker) | Direct download, no form | CC BY 4.0 | 24 months (2024-01 to 2025-12, 29.7 GB) downloaded, checksums verified, scanned in full |
| [iTIC traffic status feeds](https://itic.longdo.com/opendata/traffic-status-feeds/) | Speed and congestion level per road link, every 10 minutes | Direct download, no form | CC BY 4.0 | Samples from seven years extracted with HTTP Range |
| [iTIC events](https://itic.longdo.com/opendata/events/) | Incident records | Direct download, no form | CC BY 4.0 | Listing and README only, archives not downloaded |
| [iTIC location table](https://itic.longdo.com/opendata/location-table/) | Coordinates for link codes | Direct download | CC BY-SA 4.0 | Downloaded, used to locate links |
| [OpenStreetMap roads](https://www.openstreetmap.org/copyright) | Road geometry around Lat Krabang | Overpass query | ODbL 1.0 | Downloaded, used to match GPS points to roads |
| [TomTom city data](https://www.tomtom.com/downloads/traffic-index/) | City-wide hourly speed, free-flow speed, congestion, travel time | Direct download, no form | **None found** on the download page or in the website terms | All 11 city files downloaded and inspected |
| [BMA travel time dashboard](https://github.com/BMA-Statistics-PW/BMA-travel-time-dashboard-TH) | Peak-hour road speed from survey cars | Git clone | CC BY 4.0 | Cloned and inspected |
| [BMA Transport Index](https://github.com/BMA-Statistics-PW/BMA-Transport-Index) | Peak-hour speed by zone and year, transit ridership | Git clone | CC BY 4.0 | Cloned, speed files inspected |
| [BMA Congestion Problem](https://github.com/BMA-Statistics-PW/BMA-Congestion-Problem) | List of congestion spots and remedies | Git clone | CC BY-NC 4.0; README says public-sector and research use only | Cloned and inspected |
| [Department of Highways](https://data.doh.go.th/dataset) | Yearly AADT, vehicle-km, density, and **monthly vehicle counts at motorway toll plazas** | Direct download | Open Data Common (portal label) | 20 CSV files downloaded and inspected |
| [Department of Rural Roads](https://data.go.th/en/dataset/aadt1) | Yearly AADT per road | Direct download | Open Data Common (portal label) | 3 CSV files downloaded and inspected |
| [UTD19](https://www.research-collection.ethz.ch/handle/20.500.11850/437802) | Loop-detector flow, occupancy, some speed | Direct download from ETH's repository; the [project site](https://utd19.ethz.ch/) uses a sign-up form | CC BY-NC-SA 4.0 | All four files downloaded, checksums verified, 6.98 GB data file audited in full |
| [METR-LA / PEMS-BAY](https://zenodo.org/records/5146275) | Loop-detector speed, every 5 minutes | Direct download | CC BY 4.0 | Both downloaded in full from a mirror and inspected |
| [Chalong Rat paper](https://doi.org/10.2139/ssrn.7147223) | Toll transactions grouped to 5 minutes (as described in the abstract) | **No public data found** | Not applicable | SSRN blocks automated access; abstract read through Crossref |

The MOT Data Catalog and BEM pages were mentioned in the brief but not in its inspection list. They were not inspected.

## Corrections to the starting list

- **iTIC needs no request form** for these archives. Probe data has an archive for every month from 2017-01 to 2025-12 (108 files, about 173 GB). Link speeds run from 2017-01 to 2023-07, and iTIC marks 2023 as incomplete.
- **UTD19 can be downloaded without the sign-up form.** ETH's own repository holds the file as open access. It delivered 20 to 80 KB/s in the evening and much faster overnight (Thai time), so use the resumable script.
- **TomTom Bangkok covers six months only**, 2025-01-01 to 2025-06-30, as one city-wide series.
- **The Department of Highways links on data.go.th are dead** (404). The files moved to `data.doh.go.th`; the manifest has working links.
- **Zenodo limited downloads to about 14 KB/s.** The same METR-LA and PEMS-BAY matrices were taken from a Hugging Face mirror. The rows that did arrive from Zenodo (2,426 for METR-LA, 914 for PEMS-BAY) match the mirror; the rest was not compared.

## Sources that need a person

**Chalong Rat**: open the [paper](https://doi.org/10.2139/ssrn.7147223) in a normal browser, check for a data availability statement, then ask the corresponding author for five-minute counts by plaza and vehicle class with no transaction or card identifiers. The authors may not own the data, so the toll operator's approval may be needed. Nothing was sent.

**TomTom**: ask TomTom whether the free city files may be used and quoted in published coursework. Until then, keep the file private and do not redistribute it.

## Where the data lives

Datasets stay outside Git. The scripts use the first of these that applies:

1. The `DEEPTRAFFIC_DATA_DIR` environment variable, for example `D:/data/DeepTrafficData`.
2. A folder named `DeepTrafficData` beside the repository.
3. `data/external` in the repository, which Git ignores.

Print the folder in use with `python scripts/acquisition/paths.py`. Inside it, `raw/` holds originals, `processed/` extracts, `metadata/` download records and `reports/` results. Release 1 still reads its own file from `data/raw` in the repository.

`processed/itic/area-*.csv.gz` holds GPS rows with vehicle IDs. Never commit or share it.

## Reproduce

```bash
python scripts/acquisition/fetch.py                                   # small and medium files, checks SHA-256
python scripts/acquisition/fetch_large.py itic                        # 24 probe months, 29.7 GB, resumable; iTIC refuses parallel connections
python scripts/acquisition/fetch_large.py utd19 --workers 3           # 6.98 GB, resumable
python scripts/acquisition/itic_probe_months.py 2024-01 2025-12       # Lat Krabang extract; took about 4 hours here
python scripts/acquisition/itic_quality.py 2024-01 2025-12            # quality gate
python scripts/acquisition/itic_reliability.py 2024-03 2024-09 2025-03 2025-11
python scripts/acquisition/utd19_audit.py                             # reads UTD19 in chunks
python scripts/acquisition/audit_external.py                          # the other datasets; also needs h5py
```

`itic_quality.py` also needs `raw/osm/roads-latkrabang.json`; the query is in the manifest. The audits need numpy and pandas, the downloads only Python 3.9 or later. `itic_probe_extract.py` and `itic_feed_extract.py` are from the first pass. The BMA repositories are cloned at the commits in the manifest.

The local speed target is built from the same extract. It also needs `raw/osm/roads-latkrabang-minor.json` (query in the manifest) and SciPy:

```bash
python scripts/local_speed/target.py --jobs 3    # target and local vehicle files, about 5 minutes
python scripts/local_speed/quality.py            # results/local_speed/quality.json and hourly.csv
python scripts/local_speed/baselines.py          # runs from hourly.csv in Git, no GPS archive needed
python scripts/local_speed/models.py --stage validation   # then --stage final, then --stage explain
```

Checked with Python 3.12, numpy 2.5.5, pandas 3.1.2, scipy, scikit-learn 1.10.0, xgboost 3.5.0, torch 2.16.0 (CPU) and pytest 9.2.0. PR 1 holds the `requirements.txt` with these versions; SciPy comes with scikit-learn.
