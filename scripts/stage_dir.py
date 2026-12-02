"""The stage pack folder the Python scripts read (#501 P9): `stage` unless the environment variable STAGE_DIR names
another folder directly under the repository root (the same rule as src/utils/stageDir.ts, which the Node side uses).
Import it from a script in this directory: `from stage_dir import STAGE_DIR`."""
import os
import re
import sys

STAGE_DIR = (os.environ.get("STAGE_DIR") or "stage").strip().rstrip("/") or "stage"
if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]*", STAGE_DIR):
    sys.exit(f'STAGE_DIR "{STAGE_DIR}": must be one folder name directly under the repository root (e.g. starter)')


def pack_path(logical):
    """A path a ledger writes ("stage/overlays/cam01/x.webp", "stage/public/images/cam1.webp") as a path under the pack
    folder: "stage/" is the logical name of the pack whatever the folder is called (STAGE_DIR)."""
    return STAGE_DIR + "/" + logical.removeprefix("stage/") if logical.startswith("stage/") else logical
