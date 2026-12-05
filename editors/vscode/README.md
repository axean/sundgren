# sundgren

**A git history viewer: a map of a repository's branches around a base branch.**

**sundgren: Show History** draws the branches around a base branch as a vertical map, newest on
top: where each forked and merged, next to the commits in fixed columns. Show local branches
first, recent activity or your own, then tick or untick any in the Branches list. Filter by
author and by date (a calendar). Quiet runs of commits are folded (click ×N). Click a commit's hash to open it on GitHub or GitLab (from the `origin` remote).
Left of the hash: the files the commit changed, by kind, and the lines it added and removed.
Each branch's label shows its stage (Draft, Steady, Budding, Done, ...) and its state: merged
or not, how it stands against its remote branch, and whether it is checked out with uncommitted
changes. The circled ? explains the symbols. The map redraws by itself when a branch moves.

![The history panel](https://raw.githubusercontent.com/axean/sundgren/main/editors/vscode/images/history.png)

## Buttons and menus

Everything sundgren adds to VS Code's own UI says "sundgren:". Each place can be turned off in
Settings, under sundgren; the commands are always in the Command Palette.

- `sundgren.show.statusBar`: a tree in the status bar that opens Show History.
- `sundgren.show.sourceControlButton`: **sundgren: Show History** in the Source Control title bar.
- `sundgren.show.sourceControlMenu`: Show History when you right-click a repository in the
  Source Control view.

## Repositories

With several repositories to choose from (open folders, repositories in folders below them, their
submodules, the active file's), Show History asks which one once and remembers it for the workspace.
`sundgren.repositoryDepth` (3) is how many folder levels down to look. Worktrees aren't listed:
their branches show where they are checked out. **Repository** in the History toolbar
picks another. In the Source Control view, right-click a repository to open History there.

## Settings

| Setting                   |                                                                                                    |
| ------------------------- | -------------------------------------------------------------------------------------------------- |
| `sundgren.base`           | The base the history is drawn around. Empty: the repository's default branch.                      |
| `sundgren.protected`      | Branch name patterns the history draws in the protected colour (`main`, `master`).                 |
| `sundgren.historyPage`    | Commits of the base the history reads first, and adds with each **Load older** (50).               |
| `sundgren.historyRefresh` | Seconds between checks for changed branches, tags or HEAD; the open history redraws (5; 0: never). |
| `sundgren.path`           | A `sundgren` binary to use instead of the bundled one.                                             |

## Platforms

Linux (x64, arm64) and macOS (Intel, Apple silicon); the `sundgren` binary is bundled. sundgren is
also a command line tool: `pip install sundgren`.

More: [documentation](https://axean.github.io/sundgren/), with a live demo ·
[source](https://github.com/axean/sundgren) · [issues](https://github.com/axean/sundgren/issues).
Apache-2.0.
