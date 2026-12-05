# style

The look of sundgren, in one place: the VS Code panels and the docs site both use these files.

| File                     | What                                                                                 |
| ------------------------ | ------------------------------------------------------------------------------------ |
| `brand.css`              | Colours (light, dark, high contrast) and fonts. Change the look here.                |
| `history.css`            | The history panel, on top of `brand.css`.                                            |
| `site.css`               | The docs site: the Shibuya theme mapped onto `brand.css`, and the site's own parts.  |
| `demo.css`               | The docs site's history demo: the branch picker.                                     |
| `fonts/`                 | Inter and JetBrains Mono, both under the SIL Open Font License (licenses alongside). |
| `logo-lane-swatches.png` | Lane colours sampled from the logo, on light and dark. A reference; no page uses it. |
| `logo-lane-pairs.png`    | Local/remote lane colour pairs from the logo, on light and dark. A reference.        |
| `lane-palette.png`       | The History lane palette: 7 families with remote twins, light and dark. A reference. |

The extension build (`npm run build` in `editors/vscode`) copies this folder into
`editors/vscode/media/`. The docs build serves it as static files (`html_static_path` in
`docs/conf.py`), and the demo in `docs/_static/demo/` loads the panel's stylesheets from there.
