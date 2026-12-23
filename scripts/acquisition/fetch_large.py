"""Download the large archives with resume, then check the publisher's MD5.

  python scripts/acquisition/fetch_large.py itic --months 2024-01 2025-12
  python scripts/acquisition/fetch_large.py utd19 --workers 3

Files go to <data dir>/raw (see paths.py) and are never overwritten. A stopped
run continues from the finished parts. iTIC answers 503 to parallel connections,
so the default is one. Exits with an error if a checksum differs. Standard library only.
"""
import argparse
import concurrent.futures
import hashlib
import json
import pathlib
import time
import urllib.request

from paths import data_dir

PART = 32 << 20
ITIC = "https://itic.longdo.com/opendata/probe-data/"
UTD19 = ("https://www.research-collection.ethz.ch/server/api/core/bitstreams/"
         "e4a8f42a-15fb-42f0-9d1b-bbd1b01a4107")


def get(url, headers=None):
    return urllib.request.urlopen(
        urllib.request.Request(url, headers={"User-Agent": "python-urllib", **(headers or {})}), timeout=60)


def fetch_part(url, path, start, end):
    """Write bytes start..end to path, continuing a partial file."""
    for attempt in range(200):
        have = path.stat().st_size if path.exists() else 0
        if have == end - start + 1:
            return
        try:
            with get(url, {"Range": f"bytes={start + have}-{end}"}) as r, open(path, "ab") as f:
                if r.status != 206:
                    raise OSError(f"server ignored the range request ({r.status})")
                while block := r.read(1 << 16):
                    f.write(block)
        except OSError as e:
            print(f"retry {path.name}: {e}", flush=True)
            time.sleep(min(60, 5 * (attempt + 1)))
    raise RuntimeError(f"gave up on {path}")


def fetch(url, dest, size, md5, workers):
    """Return the manifest entry for dest, downloading it if needed."""
    if not dest.exists():
        parts = dest.parent / (dest.name + ".parts")
        parts.mkdir(parents=True, exist_ok=True)
        spans = [(i, s, min(s + PART, size) - 1) for i, s in enumerate(range(0, size, PART))]
        with concurrent.futures.ThreadPoolExecutor(workers) as ex:
            for job in [ex.submit(fetch_part, url, parts / f"{i:05d}", s, e) for i, s, e in spans]:
                job.result()
        whole = parts / "whole"
        with open(whole, "wb") as out:
            for i, _, _ in spans:
                with open(parts / f"{i:05d}", "rb") as f:
                    while block := f.read(1 << 20):
                        out.write(block)
        whole.replace(dest)
        for i, _, _ in spans:
            (parts / f"{i:05d}").unlink()
        parts.rmdir()
    m, h = hashlib.md5(), hashlib.sha256()
    with open(dest, "rb") as f:
        while block := f.read(1 << 20):
            m.update(block)
            h.update(block)
    ok = m.hexdigest() == md5 and dest.stat().st_size == size
    print("ok  " if ok else "MD5 OR SIZE DIFFERS", dest.name, flush=True)
    return {"url": url, "bytes": dest.stat().st_size, "md5_publisher": md5, "md5_ok": ok,
            "sha256": h.hexdigest(), "retrieved": time.strftime("%Y-%m-%d", time.localtime(dest.stat().st_mtime))}


def record(entry, path):
    log = data_dir() / "metadata" / "large_files.jsonl"
    log.parent.mkdir(parents=True, exist_ok=True)
    with open(log, "a", encoding="utf-8") as f:
        f.write(json.dumps({"path": path, **entry}) + "\n")


def itic(first, last, workers):
    md5 = {}
    for year in range(int(first[:4]), int(last[:4]) + 1):
        for line in get(f"{ITIC}md5sums-{year}.txt").read().decode().splitlines():
            digest, name = line.split()
            md5[name] = digest
    names = [n for n in sorted(md5) if first.replace("-", "") <= n[6:12] <= last.replace("-", "")]
    bad = 0
    for name in names:
        with get(ITIC + name) as r:
            size = int(r.headers["Content-Length"])
        dest = data_dir() / "raw" / "itic" / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        entry = fetch(ITIC + name, dest, size, md5[name], workers)
        record(entry, f"raw/itic/{name}")
        bad += not entry["md5_ok"]
    return bad


def utd19(workers):
    with get(UTD19) as r:
        meta = json.load(r)
    dest = data_dir() / "raw" / "utd19" / "utd19_u.csv"
    dest.parent.mkdir(parents=True, exist_ok=True)
    entry = fetch(UTD19 + "/content", dest, meta["sizeBytes"], meta["checkSum"]["value"], workers)
    record(entry, "raw/utd19/utd19_u.csv")
    return int(not entry["md5_ok"])


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("source", choices=["itic", "utd19"])
    ap.add_argument("--months", nargs=2, default=["2024-01", "2025-12"], metavar=("FIRST", "LAST"))
    ap.add_argument("--workers", type=int, default=1, help="connections; keep this small")
    a = ap.parse_args()
    failed = itic(*a.months, a.workers) if a.source == "itic" else utd19(a.workers)
    raise SystemExit(f"{failed} file(s) differ from the publisher's checksum" if failed else 0)
