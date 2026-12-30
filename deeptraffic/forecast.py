"""Issue one forecast, or say plainly why it cannot be issued."""

import json
import pickle

from deeptraffic import conformal, features
from deeptraffic.calibrate import CONFIG, MODELS
from deeptraffic.select import ROOT
from scripts.audit_dataset import NEAR_ZERO_BELOW


class Forecaster:
    def __init__(self):
        self.config = json.loads(CONFIG.read_text(encoding="utf-8"))
        self.name = self.config["product_model"]
        self.model = pickle.loads(MODELS.read_bytes())[self.name]
        saved = json.loads((ROOT / "results" / "calibration.json").read_text(encoding="utf-8"))
        self.calibration = saved["models"][self.name]["interval"]

    def forecast(self, volume, target):
        """Forecast hour `target` from volumes observed before it."""
        history = volume[volume.index < target]  # the target itself is never read
        missing = features.missing_inputs(history, target)
        if missing:
            return {"status": "unavailable", "target": target, "missing": missing}
        x = features.build_features(history, [target])
        p = self.model.predict(x)
        lo, hi = conformal.apply(self.calibration, x.index, p)
        suspect = [c for c in features.LAG_COLUMNS if x[c].iloc[0] < NEAR_ZERO_BELOW]
        return {"status": "suspect_input" if suspect else "ok", "target": target,
                "forecast": float(p[0]), "low": float(lo[0]), "high": float(hi[0]),
                "last_hour": float(x["lag_1"].iloc[0])}
