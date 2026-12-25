"""Export Bangkok's one-day junction counts near KMITL for the browser app in web/.

    python -m scripts.export_counts

Reads the committed rows in results/local_counts. The city counted each place on single days,
from 07:00 to 19:00, in three periods. Nothing is added, averaged or filled in here.
"""

import csv
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).parents[1]
PERIODS = {"7-9": (7, 9), "9-17": (9, 17), "17-19": (17, 19)}
# The source has no motorcycle column, so motorcycles are missing, not zero.
TYPES = {"car": ("Car",), "van": ("Van",), "bus": ("Bus", "Minibus"), "truck": ("Truck",), "three_wheeler": ("3Cycle",)}
# (English, Thai). The Thai is the source's, with its short forms written out.
SITES = {
    "วัดพลมานีย์": ("Wat Phon Mani", "วัดพลมานีย์"),
    "หน้าหมู่บ้านเอื้ออาทรลาดกระบัง 2": ("Ua-Athon Lat Krabang 2 estate", "หน้าหมู่บ้านเอื้ออาทรลาดกระบัง 2"),
    "ลาดกระบัง 54": ("Soi Lat Krabang 54", "ลาดกระบัง 54"),
    "ลาดกระบัง - ฉลองกรุง": ("Lat Krabang and Chalong Krung", "แยกลาดกระบัง - ฉลองกรุง"),
    "จุดกลับรถแอมคาร์ออดิโอ": ("U-turn at Am Car Audio", "จุดกลับรถแอมคาร์ออดิโอ"),
    "ต่างระดับหลวงแพ่งตะวันตก": ("Luang Phaeng West interchange", "ต่างระดับหลวงแพ่งตะวันตก"),
    "จุดกลับรถการประปา สาขาสุวรรณภูมิ": ("U-turn at the waterworks", "จุดกลับรถการประปา สาขาสุวรรณภูมิ"),
    "สนามบินสุวรรณภูมิ": ("Suvarnabhumi 4 junction", "แยกทางเข้าสนามบินสุวรรณภูมิ"),
    "เจ้าคุณทหาร - ฉลองกรุง": ("Chao Khun Thahan and Chalong Krung", "แยกเจ้าคุณทหาร - ฉลองกรุง"),
    "นิคมอุตสาหกรรมลาดกระบัง": ("Lat Krabang Industrial Estate", "นิคมอุตสาหกรรมลาดกระบัง"),
    "หน้า บ.เฟิร์ส ทรานสปอร์ต": ("In front of First Transport", "หน้า บ.เฟิร์ส ทรานสปอร์ต"),
    "ฉลองกรุง 42": ("Soi Chalong Krung 42", "ฉลองกรุง 42"),
    "หน้าคณะเทคโนโลยีการเกษตร, สำนักหอสมุดกลาง": ("KMITL, central library", "หน้าสำนักหอสมุดกลาง KMITL"),
    "อ่อนนุช - กิ่งแก้ว": ("On Nut and King Kaeo", "แยกอ่อนนุช - กิ่งแก้ว"),
    "หน้าตลาดมาร์เก็ตแลนด์": ("Market Land", "หน้าตลาดมาร์เก็ตแลนด์"),
}
ROADS = {
    "ประชาพัฒนา": "Pracha Phatthana", "หลวงแพ่ง": "Luang Phaeng", "ลาดกระบัง 54": "Soi Lat Krabang 54", "ลาดกระบัง": "Lat Krabang",
    "ฉลองกรุง": "Chalong Krung", "ทางขึ้นมอเตอร์เวย์": "Motorway ramp", "สุวรรณภูมิ 4": "Suvarnabhumi 4", "เจ้าคุณทหาร": "Chao Khun Thahan",
    "ฉลองกรุง 31": "Soi Chalong Krung 31", "ฉลองกรุง 42": "Soi Chalong Krung 42", "ส่วนบุคคล": "Private lane", "กิ่งแก้ว": "King Kaeo", "อ่อนนุช": "On Nut",
}


def export(source):
    surveys = {}
    for r in csv.DictReader(source.open(encoding="utf-8")):
        counts = {t: [sum(int(r[f"{c}_{p}"]) for c in columns) for p in PERIODS] for t, columns in TYPES.items()}
        if sum(map(sum, counts.values())) != int(r["total"]):
            raise ValueError(f"parts do not add up: {r['date']} {r['site']} {r['road']}")
        en, th = SITES[r["site"]]
        survey = surveys.setdefault((r["date"], r["site"]), {"date": r["date"], "site": {"en": en, "th": th}, "km": float(r["km"]), "roads": []})
        survey["roads"].append({"name": {"en": ROADS[r["road"]], "th": r["road"]}, "total": int(r["total"]), "counts": counts})
    for s in surveys.values():
        s["roads"].sort(key=lambda road: -road["total"])
    return {
        "source_sha256": hashlib.sha256(source.read_bytes()).hexdigest(),
        "source": {"name": "Traffic and Transportation Department, Bangkok (data.bangkok.go.th)", "url": "https://data.bangkok.go.th/dataset/traffic_volume2568"},
        "within_km": 5, "periods": [list(p) for p in PERIODS.values()], "types": list(TYPES),
        "surveys": sorted(surveys.values(), key=lambda s: (s["km"], s["date"])),
    }


if __name__ == "__main__":
    out = ROOT / "web" / "data" / "counts.json"
    out.write_text(json.dumps(export(ROOT / "results" / "local_counts" / "near_kmitl.csv"), ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    print(f"Exported {out.relative_to(ROOT)}, {out.stat().st_size:,} bytes")
