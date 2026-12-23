import pathlib
import shutil
import subprocess
import sys

SCRIPT = pathlib.Path(__file__).parents[1] / "scripts" / "acquisition" / "paths.py"


def run(script, env=None):
    import os
    base = {k: v for k, v in os.environ.items() if k != "DEEPTRAFFIC_DATA_DIR"}
    out = subprocess.run([sys.executable, str(script)], env={**base, **(env or {})}, capture_output=True, text=True, check=True)
    return pathlib.Path(out.stdout.strip())


def install(repo):
    target = repo / "scripts" / "acquisition" / "paths.py"
    target.parent.mkdir(parents=True)
    shutil.copy(SCRIPT, target)
    return target


def test_environment_variable_wins(tmp_path):
    (tmp_path / "DeepTrafficData").mkdir()
    script = install(tmp_path / "repo")
    assert run(script, {"DEEPTRAFFIC_DATA_DIR": str(tmp_path / "other")}) == (tmp_path / "other").resolve()


def test_sibling_folder_found_from_a_worktree(tmp_path):
    (tmp_path / "DeepTrafficData").mkdir()
    script = install(tmp_path / "repo" / ".claude" / "worktrees" / "x")
    assert run(script) == (tmp_path / "DeepTrafficData").resolve()


def test_default_stays_in_the_ignored_folder(tmp_path):
    script = install(tmp_path / "repo")
    assert run(script) == (tmp_path / "repo" / "data" / "external").resolve()
