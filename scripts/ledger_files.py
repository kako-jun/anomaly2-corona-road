"""The anomaly ledger for the Python scripts (#501 P4).

The ledger is two files merged at build time (stage/anomalies.yaml and src/engine/anomalies.yaml, with the stage's
engine_overrides applied; src/utils/ledgerFiles.ts). A script that needs every entry (the memos) reads the merged list
through Node (scripts/ledger-memos.mjs) instead of parsing one YAML file. Scripts that look only at image anomalies
(overlays) may keep reading stage/anomalies.yaml: the engine ships no image anomaly. Node >= 22.18 must be on PATH.
"""
import json
import pathlib
import subprocess
import sys


def ledger_memos():
    """[{id, ja, en}] for every merged ledger entry that has a `memo`, in ledger order."""
    try:
        done = subprocess.run(
            ["node", str(pathlib.Path(__file__).resolve().parent / "ledger-memos.mjs")],
            check=True, capture_output=True, text=True)
    except FileNotFoundError:
        sys.exit("ledger_files: `node` not found (Node >= 22.18 is required on PATH to read the merged ledger).")
    except subprocess.CalledProcessError as e:
        sys.exit(f"ledger_files: reading the merged ledger through Node failed (exit {e.returncode}).\n{e.stderr}")
    return json.loads(done.stdout)
