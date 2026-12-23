"""Download the files listed in docs/data/DATA_ACQUISITION_MANIFEST.json and check them.

  python scripts/acquisition/fetch.py            # download + verify
  python scripts/acquisition/fetch.py --verify   # verify only
  python scripts/acquisition/fetch.py --only tomtom doh

Files go to <data dir>/raw, outside Git (see paths.py), unless --dest says otherwise. Entries with "large": true are skipped
unless named with --only. Uses the standard library only.
"""
import argparse
import hashlib
import json
import pathlib
import sys
import urllib.request

from paths import data_dir

MANIFEST = pathlib.Path(__file__).parents[2] / "docs" / "data" / "DATA_ACQUISITION_MANIFEST.json"


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def download(url, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_suffix(path.suffix + ".part")
    req = urllib.request.Request(url, headers={"User-Agent": "python-urllib"})
    with urllib.request.urlopen(req, timeout=60) as r, open(part, "wb") as f:
        for block in iter(lambda: r.read(1 << 20), b""):
            f.write(block)
    part.replace(path)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dest", type=pathlib.Path, default=data_dir() / "raw")
    ap.add_argument("--only", nargs="*", help="source ids")
    ap.add_argument("--verify", action="store_true", help="check existing files, download nothing")
    a = ap.parse_args()
    failed = 0
    for e in json.loads(MANIFEST.read_text(encoding="utf-8"))["files"]:
        if a.only and e["source"] not in a.only:
            continue
        if e.get("large") and not a.only:
            print("skip (large)", e["path"])
            continue
        path = a.dest / e["path"]
        try:
            if not path.exists():
                if a.verify:
                    raise FileNotFoundError("not downloaded")
                download(e["url"], path)
            ok = sha256(path) == e["sha256"]
        except OSError as err:
            print("FAIL", e["path"], err)
            failed += 1
            continue
        failed += not ok
        print("ok  " if ok else "HASH DIFFERS (source changed or download incomplete)", e["path"])
    sys.exit(bool(failed))


if __name__ == "__main__":
    main()
