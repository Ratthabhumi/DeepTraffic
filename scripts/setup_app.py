"""Prepare a fresh copy: download the dataset, check it, train the models.

    python -m scripts.setup_app

Steps already done are skipped. The download is accepted only if the CSV has
the checksum recorded by the audit.
"""

import gzip
import hashlib
import io
import sys
import urllib.request
import zipfile

from scripts.audit_dataset import DEFAULT_CSV, SHA256

URL = "https://archive.ics.uci.edu/static/public/492/metro+interstate+traffic+volume.zip"


def extract(archive):
    """The CSV bytes inside UCI's ZIP, which holds a .csv.gz."""
    with zipfile.ZipFile(io.BytesIO(archive)) as z:
        content = gzip.decompress(z.read("Metro_Interstate_Traffic_Volume.csv.gz"))
    if hashlib.sha256(content).hexdigest() != SHA256:
        raise ValueError("the downloaded dataset is not the audited version (checksum mismatch)")
    return content


def main():
    if not DEFAULT_CSV.is_file():
        print("Downloading the dataset from UCI (CC BY 4.0)...")
        with urllib.request.urlopen(URL, timeout=60) as response:
            content = extract(response.read())
        DEFAULT_CSV.parent.mkdir(parents=True, exist_ok=True)
        DEFAULT_CSV.write_bytes(content)
    from deeptraffic import calibrate

    if not calibrate.MODELS.is_file():
        print("Training the models, about 1 minute...")
        calibrate.main()
    print("Ready. Start the app with: streamlit run app.py --server.address localhost")


if __name__ == "__main__":
    sys.exit(main())
