"""Where the large external datasets live. Never inside Git.

Order: 1) the DEEPTRAFFIC_DATA_DIR environment variable, 2) a DeepTrafficData
folder beside the repository, 3) data/external in this checkout (Git ignores it).
"""
import os
import pathlib


def data_dir():
    if env := os.environ.get("DEEPTRAFFIC_DATA_DIR"):
        return pathlib.Path(env).expanduser().resolve()
    here = pathlib.Path(__file__).resolve()
    for parent in here.parents:  # walking up also works from a git worktree
        if (parent / "DeepTrafficData").is_dir():
            return parent / "DeepTrafficData"
    return here.parents[2] / "data" / "external"


if __name__ == "__main__":
    print(data_dir())
