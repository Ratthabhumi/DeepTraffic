"""Extract link-speed records for named roads from the iTIC traffic-status archive.

The monthly archives are plain tar files (2-18 GB) holding one gzipped XML
snapshot every 10 minutes for the whole country. The server honours HTTP Range,
so this script walks the tar headers remotely and downloads only the snapshots
it needs. It also accepts a local (even truncated) tar file.

Source licence: CC BY 4.0, iTIC Foundation. Output is a CSV outside Git.

Example (first 7 days of June 2019, one snapshot per hour):
  python scripts/acquisition/itic_feed_extract.py 2019-06 out.csv --days 7 --step 60
"""
import argparse
import csv
import gzip
import re
import time
import urllib.error
import urllib.request

BASE = "https://itic.longdo.com/opendata/traffic-status-feeds"
ROADS = (r"Chalong ?Krung|Lat ?Krabang|King Mongkut|Khum ?Klao|Rom ?Klao|"
         r"Chaokhun Thahan|Luang Phaeng|Lam Ko Phai|Pracha Phatthana")
FIELDS = ["snapshot", "report_time", "start_time", "loc_version", "from_code", "from_offset",
          "from_dir", "to_code", "to_offset", "to_dir", "level", "speed_kmh", "description"]


def tag(name, text):
    m = re.search(rf"<{name}>\s*([^<]*?)\s*</{name}>", text)
    return m.group(1) if m else ""


def parse_snapshot(name, xml, pattern):
    for msg in xml.split("</TrafficMessage>"):
        desc = tag("Description", msg)
        if not desc or not pattern.search(desc):
            continue
        head, _, tail = msg.partition("</From>")
        yield [name, tag("dateTime", msg), tag("StartAt", msg), tag("Version", msg),
               tag("locCode", head), tag("offset", head), tag("direction", head),
               tag("locCode", tail), tag("offset", tail), tag("direction", tail),
               tag("Quantity", msg), tag("LinkSpeed", msg), desc]


class Remote:
    def __init__(self, url):
        self.url, self.bytes = url, 0

    def read(self, start, length):
        req = urllib.request.Request(self.url, headers={"Range": f"bytes={start}-{start + length - 1}"})
        for attempt in range(6):
            try:
                with urllib.request.urlopen(req, timeout=60) as r:
                    if r.status != 206 and start:  # an uncached file may answer 200 from byte 0
                        raise ConnectionError("server ignored the Range header")
                    data = r.read(length)
                    self.bytes += len(data)
                    return data
            except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
                if isinstance(e, urllib.error.HTTPError) and e.code == 416:
                    return b""
                time.sleep(2 ** attempt)
        raise RuntimeError(f"gave up reading {self.url} at {start}")


class Local:
    def __init__(self, path):
        self.f, self.bytes = open(path, "rb"), 0

    def read(self, start, length):
        self.f.seek(start)
        return self.f.read(length)


def walk(src):
    """Yield (name, data_offset, size) for each tar member, reading headers only."""
    pos = 0
    while True:
        h = src.read(pos, 512)
        if len(h) < 512 or not h.strip(b"\0"):
            return
        name = h[:100].rstrip(b"\0").decode()
        size = int(h[124:136].strip(b"\0 ") or b"0", 8)
        yield name, pos + 512, size
        pos += 512 + (size + 511) // 512 * 512


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("month", help="YYYY-MM, or a local .tar path")
    ap.add_argument("out")
    ap.add_argument("--days", type=int, default=31, help="stop after this day of the month")
    ap.add_argument("--step", type=int, default=10, help="minutes between snapshots (multiple of 10)")
    ap.add_argument("--roads", default=ROADS, help="regex on the link description")
    a = ap.parse_args()
    pattern = re.compile(a.roads, re.I)
    if a.month.endswith(".tar"):
        src = Local(a.month)
    else:
        src = Remote(f"{BASE}/{a.month[:4]}/{a.month}-main.tar")
    n = rows = bad = 0
    with open(a.out, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(FIELDS)
        for name, off, size in walk(src):
            m = re.search(r"(\d{8})(\d{2})(\d{2})-", name)
            if not m:
                continue
            if int(m.group(1)[6:]) > a.days:
                break
            if (int(m.group(2)) * 60 + int(m.group(3))) % a.step:
                continue
            blob = src.read(off, size)
            try:
                xml = gzip.decompress(blob).decode("utf-8", "replace")
            except (EOFError, OSError):
                bad += 1
                continue
            stamp = m.group(1) + m.group(2) + m.group(3)
            for row in parse_snapshot(stamp, xml, pattern):
                w.writerow(row)
                rows += 1
            n += 1
    print(f"{a.month}: {n} snapshots, {bad} unreadable, {rows} rows, {src.bytes / 1e6:.0f} MB fetched")


if __name__ == "__main__":
    main()
