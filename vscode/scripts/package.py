"""Compatibility entry point; all VSIX packages are now built by official vsce."""
from pathlib import Path
import subprocess
import sys

sys.exit(subprocess.call(["node", "scripts/release.js"], cwd=Path(__file__).resolve().parents[1]))
