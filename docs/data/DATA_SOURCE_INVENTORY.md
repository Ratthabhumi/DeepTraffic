# Data source inventory

Checked on 2026-12-22. "Inspected" means the actual file was opened and measured. Figures are in [DATASET_QUALITY_REPORT.md](DATASET_QUALITY_REPORT.md), the choice is in [DATASET_RECOMMENDATION.md](DATASET_RECOMMENDATION.md), and hashes and exact URLs are in [DATA_ACQUISITION_MANIFEST.json](DATA_ACQUISITION_MANIFEST.json).

## Access and status

| Source | What it measures | Access | Licence as stated by the source | Status here |
|---|---|---|---|---|
| [iTIC probe archive](https://itic.longdo.com/opendata/probe-data/) | GPS points: position, speed, heading (vehicles that carry a tracker) | Direct download, no form | CC BY 4.0 | One full month (2025-11, 1.4 GB) downloaded and scanned |
| [iTIC traffic status feeds](https://itic.longdo.com/opendata/traffic-status-feeds/) | Speed and congestion level per road link, every 10 minutes | Direct download, no form | CC BY 4.0 | Samples from seven years extracted with HTTP Range |
| [iTIC events](https://itic.longdo.com/opendata/events/) | Incident records | Direct download, no form | CC BY 4.0 | Listing and README only, archives not downloaded |
| [iTIC location table](https://itic.longdo.com/opendata/location-table/) | Coordinates for link codes | Direct download | CC BY-SA 4.0 | Downloaded, used to locate links |
| [TomTom city data](https://www.tomtom.com/downloads/traffic-index/) | City-wide hourly speed, free-flow speed, congestion, travel time | Direct download, no form | **None found** on the download page or in the website terms | All 11 city files downloaded and inspected |
| [BMA travel time dashboard](https://github.com/BMA-Statistics-PW/BMA-travel-time-dashboard-TH) | Peak-hour road speed from survey cars | Git clone | CC BY 4.0 | Cloned and inspected |
| [BMA Transport Index](https://github.com/BMA-Statistics-PW/BMA-Transport-Index) | Peak-hour speed by zone and year, transit ridership | Git clone | CC BY 4.0 | Cloned, speed files inspected |
| [BMA Congestion Problem](https://github.com/BMA-Statistics-PW/BMA-Congestion-Problem) | List of congestion spots and remedies | Git clone | CC BY-NC 4.0; README says public-sector and research use only | Cloned and inspected |
| [Department of Highways](https://data.doh.go.th/dataset) | Yearly AADT, vehicle-km, density, and **monthly vehicle counts at motorway toll plazas** | Direct download | Open Data Common (portal label) | 20 CSV files downloaded and inspected |
| [Department of Rural Roads](https://data.go.th/en/dataset/aadt1) | Yearly AADT per road | Direct download | Open Data Common (portal label) | 3 CSV files downloaded and inspected |
| [UTD19](https://www.research-collection.ethz.ch/handle/20.500.11850/437802) | Loop-detector flow, occupancy, some speed | Direct download from ETH's repository; the [project site](https://utd19.ethz.ch/) uses a sign-up form | CC BY-NC-SA 4.0 | Manual and detector list downloaded; the 6.98 GB data file was **only sampled** |
| [METR-LA / PEMS-BAY](https://zenodo.org/records/5146275) | Loop-detector speed, every 5 minutes | Direct download | CC BY 4.0 | Both downloaded in full from a mirror and inspected |
| [Chalong Rat paper](https://doi.org/10.2139/ssrn.7147223) | Toll transactions grouped to 5 minutes (as described in the abstract) | **No public data found** | Not applicable | SSRN blocks automated access; abstract read through Crossref |

The MOT Data Catalog and BEM pages were mentioned in the brief but not in its inspection list. They were not inspected.

## Corrections to the starting list

- **iTIC needs no request form** for these archives. Probe data has an archive for every month from 2017-01 to 2025-12 (108 files, about 173 GB). Link speeds run from 2017-01 to 2023-07, and iTIC marks 2023 as incomplete.
- **UTD19 can be downloaded without the sign-up form.** ETH's own repository holds the file as open access. It delivered only about 19 KB/s, so a full download was not practical.
- **TomTom Bangkok covers six months only**, 2025-01-01 to 2025-06-30, as one city-wide series.
- **The Department of Highways links on data.go.th are dead** (404). The files moved to `data.doh.go.th`; the manifest has working links.
- **Zenodo limited downloads to about 14 KB/s.** The same METR-LA and PEMS-BAY matrices were taken from a Hugging Face mirror. The rows that did arrive from Zenodo (2,426 for METR-LA, 914 for PEMS-BAY) match the mirror; the rest was not compared.

## Sources that need a person

**UTD19 project site** (only if the ETH copy is not enough): open <https://utd19.ethz.ch/>, go to "Sign up", tick the three conditions (they include academic or non-commercial use and citing Loder et al. 2019), enter name, e-mail and organisation, and wait for the e-mailed link. Nothing was submitted.

**Chalong Rat**: open the [paper](https://doi.org/10.2139/ssrn.7147223) in a normal browser, check for a data availability statement, then ask the corresponding author for five-minute counts by plaza and vehicle class with no transaction or card identifiers. The authors may not own the data, so the toll operator's approval may be needed. Nothing was sent.

**TomTom**: ask TomTom whether the free city files may be used and quoted in published coursework. Until then, keep the file private and do not redistribute it.

## Reproduce

```bash
python scripts/acquisition/fetch.py --dest data/external            # small and medium files, checks SHA-256
python scripts/acquisition/fetch.py --dest data/external --only itic-probe   # the 1.4 GB probe month
python scripts/acquisition/itic_probe_extract.py data/external/itic/PROBE-202511.tar.bz2 data/external/itic/links/probe-202511-hourly.csv
python scripts/acquisition/itic_feed_extract.py 2019-06 data/external/itic/links/2019-06.csv --days 7 --step 60
python scripts/acquisition/audit_external.py data/external   # recomputes the main report figures; needs pandas, h5py
```

The scripts need Python 3.9 or later. Only `audit_external.py` needs other packages. The BMA repositories are cloned at the commits in the manifest. Everything lands in `data/external/`, which Git ignores.
