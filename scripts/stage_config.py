"""The stage settings (stage/stage.config.ts) for the Python scripts.

`STAGE` is the settings as a dict, read through Node (scripts/stage-config.mjs), so no name or key of the stage is
written in a script. Node >= 22.18 must be on PATH (it loads the .ts file directly). Import it from a script in this
directory: `from stage_config import STAGE`.
"""
import json
import pathlib
import subprocess
import sys

_NEED_NODE = "the stage settings are read through Node: Node >= 22.18 is required on PATH"


def _load():
    try:
        done = subprocess.run(
            ["node", str(pathlib.Path(__file__).resolve().parent / "stage-config.mjs")],
            check=True, capture_output=True, text=True)
    except FileNotFoundError:
        sys.exit(f"stage_config: `node` not found. {_NEED_NODE}.")
    except subprocess.CalledProcessError as e:
        sys.exit(f"stage_config: reading the stage settings (stage.config.ts of the stage pack folder) through Node failed (exit {e.returncode}). "
                 f"{_NEED_NODE}.\n--- node stderr ---\n{e.stderr}")
    return json.loads(done.stdout)


STAGE = _load()
SAVE_KEY = STAGE["save"]["key"]

# The story (`story` in the stage settings; None = a stage with no story). The scripts name no person themselves:
# STEP_FLAGS are the flags of the persons before the final one, FINAL_FLAG the final person's (None with no story),
# PERSON_FLAGS all of them in the order they are found (the investigation note's stages after "start" and "none").
STORY = STAGE.get("story")
STEP_FLAGS = [s["flag"] for s in STORY["steps"]] if STORY else []
FINAL_FLAG = STORY["final"]["flag"] if STORY else None
PERSON_FLAGS = STEP_FLAGS + ([FINAL_FLAG] if FINAL_FLAG else [])


def flags_through(flag):
    """The saved flags of a game that has found every person up to and including `flag` (in story order)."""
    return {f: True for f in PERSON_FLAGS[:PERSON_FLAGS.index(flag) + 1]}
