"""What the extension reads from git about a demo repository, recorded by the docs build.

The docs demos can't run git. They get this output instead and parse it with the extension's own
parsers (editors/vscode/src/git-output.ts), so the commands here are the extension's
(editors/vscode/src/git.ts).
"""

from __future__ import annotations

import subprocess
from typing import Any


def output(repo: str, *args: str) -> str:
    return subprocess.run(
        ["git", "-C", repo, *args], check=True, capture_output=True, text=True
    ).stdout


def recorded(repo: str, oids: list[str]) -> dict[str, Any]:
    """The stats of `oids`: their files and lines changed."""
    return {
        "numstat": output(
            repo,
            "log",
            "--no-walk=unsorted",
            "--format=%x1e%H",
            "--raw",
            "--numstat",
            "--diff-merges=first-parent",
            *oids,
        )
    }
