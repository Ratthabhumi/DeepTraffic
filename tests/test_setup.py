import gzip
import io
import zipfile

import pytest

from scripts import setup_app


def test_a_changed_dataset_is_rejected():
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as z:
        z.writestr("Metro_Interstate_Traffic_Volume.csv.gz", gzip.compress(b"not the audited file"))
    with pytest.raises(ValueError, match="checksum"):
        setup_app.extract(buffer.getvalue())
