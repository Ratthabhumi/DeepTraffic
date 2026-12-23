"""Step 2. Refit the frozen models, then calibrate intervals.

    python -m deeptraffic.calibrate

Each model is refitted once on train plus validation with the frozen settings.
Calibration data is used only for interval widths. Test rows are not loaded.
"""

import json
import pickle
from concurrent.futures import ProcessPoolExecutor

from deeptraffic import conformal, data, features, metrics
from deeptraffic.select import ROOT, fit_one, write_json

CONFIG = ROOT / "configs" / "frozen.json"
MODELS = ROOT / "models" / "models.pkl"  # local file; only unpickle one you built


def main():
    config = json.loads(CONFIG.read_text(encoding="utf-8"))
    volume = data.load_volume("calibration")
    x, y = features.supervised(volume, data.bounds("train")[0], data.bounds("validation")[1])
    x_cal, y_cal = features.supervised(volume, *data.bounds("calibration"))
    assert list(x.columns) == config["features"]

    jobs = [(name, {**params, **({"seed": config["seed"]} if params else {})}, (x, y), None)
            for name, params in config["models"].items()]
    with ProcessPoolExecutor(2) as pool:  # only two models take time; more workers only cost memory
        fitted = dict(zip(config["models"], pool.map(fit_one, jobs)))

    spec = config["interval"]
    result = {"refit_samples": len(x), "calibration_samples": len(x_cal), "models": {}}
    for name, model in fitted.items():
        p = model.predict(x_cal)
        result["models"][name] = {
            "calibration_point_metrics": metrics.point(y_cal, p),
            "interval": conformal.calibrate(x_cal.index, y_cal, p, spec["grouping"], spec["alpha"]),
        }
    MODELS.parent.mkdir(exist_ok=True)
    MODELS.write_bytes(pickle.dumps(fitted))
    write_json(ROOT / "results" / "calibration.json", result)
    for name, r in result["models"].items():
        print(name, r["calibration_point_metrics"], "global half-width", round(r["interval"]["global"], 1))


if __name__ == "__main__":
    main()
