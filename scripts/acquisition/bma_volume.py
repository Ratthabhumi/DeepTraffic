"""Download Bangkok's one-day junction counts (2023 onward) and list those near KMITL.

  python scripts/acquisition/bma_volume.py           # 46 small files on 2026-12-25
  python scripts/acquisition/bma_volume.py --near    # needs pandas and openpyxl

Files go to raw/bma_volume in the data folder, not to Git: the portal states no licence.
"""
import argparse
import hashlib
import io
import json
import urllib.request

from paths import data_dir

DATASETS = ("traffic_volume", "traffic_volume2568", "traffic_volume2569")
API = "https://data.bangkok.go.th/api/3/action/package_show?id="
FOLDER = data_dir() / "raw" / "bma_volume"
KMITL, NEAR_KM = (13.7299, 100.7782), 5
ROADS = "ลาดกระบัง|ฉลองกรุง|หลวงแพ่ง|เจ้าคุณทหาร"


def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=60).read()


def download():
    FOLDER.mkdir(parents=True, exist_ok=True)
    log = []
    for name in DATASETS:
        for r in json.loads(get(API + name))["result"]["resources"]:
            data, file = get(r["url"]), f"{name}__{r['url'].rsplit('/', 1)[1]}"
            (FOLDER / file).write_bytes(data)
            log.append({"file": file, "url": r["url"], "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()})
    (FOLDER / "manifest.json").write_text(json.dumps(log, ensure_ascii=False, indent=1), encoding="utf-8")
    print(len(log), "files in", FOLDER)


def near():
    """Rows within NEAR_KM or on a named local road. Some coordinates in the source are wrong, so check by name too."""
    import numpy as np
    import pandas as pd
    tables = []
    for f in sorted(FOLDER.glob("traffic_volume*")):
        if f.suffix == ".csv":
            raw = f.read_bytes()
            try:
                sheets = [pd.read_csv(io.StringIO(raw.decode("utf-8-sig")))]
            except UnicodeDecodeError:
                sheets = [pd.read_csv(io.StringIO(raw.decode("cp874")))]
        else:
            sheets = list(pd.read_excel(f, sheet_name=None).values())
        for d in sheets:
            d.columns = [str(c).strip() for c in d.columns]
            tables.append(d.rename(columns={"Lat.": "Lat", "Lon.": "Long", "Lon": "Long"}).assign(file=f.name))
    a = pd.concat(tables, ignore_index=True)
    lat, lon = (pd.to_numeric(a[c], errors="coerce") for c in ("Lat", "Long"))
    a["km"] = np.hypot((lat - KMITL[0]) * 110.6, (lon - KMITL[1]) * 108.2).round(2)
    pick = a[(a.km < NEAR_KM) | a.Road.astype(str).str.contains(ROADS)]
    pick.dropna(axis=1, how="all").to_csv(FOLDER / "near_latkrabang.csv", index=False, encoding="utf-8-sig")
    print(pick[["Date", "Crossroads", "Road", "Total_Vol", "km"]].to_string())


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--near", action="store_true")
    near() if ap.parse_args().near else download()
