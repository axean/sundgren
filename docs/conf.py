"""Sphinx config for the sundgren site."""

import os
import sys
import tomllib
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent / "_ext"))
# The demo generator (tools/demo_graph.py), run by the build.
sys.path.insert(0, str(Path(__file__).parents[1] / "tools"))

from sundgren_banner import main_banner, preview_banner, release_label

_pyproject = tomllib.loads((Path(__file__).parents[1] / "pyproject.toml").read_text("utf-8"))
# docs.yml sets these: a release build (the live site), the pull request of a preview, or the
# preview of main (GITHUB_SHA is the commit it is built from).
_released = os.environ.get("SUNDGREN_DOCS_RELEASED") == "true"
_pr = int(os.environ.get("SUNDGREN_DOCS_PR") or 0)
_main = os.environ.get("SUNDGREN_DOCS_MAIN") == "true"

project = "sundgren"
author = "Axel E. Andersson"
copyright = "2026, Axel E. Andersson"

extensions = ["myst_parser", "sundgren_docs"]
myst_enable_extensions = ["alert"]
myst_heading_anchors = 3
exclude_patterns = ["_build", "examples", "Thumbs.db", ".DS_Store"]
root_doc = "index"

html_theme = "shibuya"
html_title = "sundgren"
html_baseurl = "https://axean.github.io/sundgren/"
# style/ (brand.css, the panels' and the site's stylesheets, fonts) is shared with the VS Code
# extension; its files land in _static/ next to these.
html_static_path = ["_static", "../style"]
# Files served as they are: history.html sends the old History page's address to the start page.
html_extra_path = ["_extra"]
templates_path = ["_templates"]
html_copy_source = False
html_show_sourcelink = False
html_favicon = "_static/brand/favicon.ico"
html_theme_options = {
    "accent_color": "orange",
    "light_logo": "_static/brand/sundgren-icon-128.png",
    "dark_logo": "_static/brand/sundgren-icon-128.png",
    "page_layout": "compact",
    "github_url": "https://github.com/axean/sundgren",
    "nav_links": [
        {"title": "History", "url": "index"},
        {"title": "Changelog", "url": "changelog"},
        # Filled in from environments.json by _static/environments.js (built from
        # editors/vscode/src/docs/environments.ts); these are the fallback.
        {
            "title": "Development",
            "url": "development",
            "children": [
                {
                    "title": "Live site",
                    "url": "https://axean.github.io/sundgren/",
                    "summary": "The latest release",
                },
                {
                    "title": "main",
                    "url": "https://axean.github.io/sundgren/main/",
                    "summary": "Preview of main",
                },
            ],
        },
    ],
    "show_ai_links": False,
    "announcement": (
        main_banner(os.environ.get("GITHUB_SHA", "")) if _main and not _pr else preview_banner(_pr)
    ),
}
html_context = {
    "source_type": "github",
    "source_user": "axean",
    "source_repo": "sundgren",
    "sundgren_release_label": release_label(
        _pyproject["project"]["version"], _released, _pr, _main
    ),
}
