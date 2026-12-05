//! Reading history with the git CLI.

use std::path::{Path, PathBuf};
use std::process::Command;

use serde::Serialize;

use crate::{Error, Result};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum RefKind {
    Branch,
    Remote,
    Tag,
    Other,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Ref {
    /// Short name: `main`, `origin/main`, `v1.0`, `HEAD`.
    pub name: String,
    pub kind: RefKind,
}

const FIELD: char = '\x1f';

pub(crate) fn git(repo: &Path) -> Command {
    let mut cmd = Command::new("git");
    cmd.arg("--no-pager")
        .args(["-c", "log.showSignature=false", "-c", "color.ui=false"])
        .arg("-C")
        .arg(repo);
    cmd
}

pub(crate) fn output(mut cmd: Command) -> Result<String> {
    let out = cmd
        .output()
        .map_err(|e| Error::failure(format!("can't run git: {e}")))?;
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr);
        let msg = stderr.trim().trim_start_matches("fatal: ");
        return Err(Error::failure(format!("git: {msg}")));
    }
    Ok(String::from_utf8_lossy(&out.stdout).into_owned())
}

/// The top of the work tree that contains `repo`.
pub fn toplevel(repo: &Path) -> Result<PathBuf> {
    let mut cmd = git(repo);
    cmd.args(["rev-parse", "--show-toplevel"]);
    Ok(PathBuf::from(output(cmd)?.trim_end_matches('\n')))
}

/// The commit `rev` names.
pub fn resolve(repo: &Path, rev: &str) -> Result<String> {
    let mut cmd = git(repo);
    cmd.args(["rev-parse", "--verify", "--quiet", "--end-of-options"])
        .arg(format!("{rev}^{{commit}}"));
    match output(cmd) {
        Ok(oid) => Ok(oid.trim().to_owned()),
        Err(_) => Err(Error::usage(format!("{rev} is not a commit"))),
    }
}

/// A date in unix seconds: given as such, or as `git log --since` reads it (`2026-10-01`,
/// `2 weeks ago`). Git reads text without a date in it as now, so that is refused.
pub fn date(repo: &Path, text: &str) -> Result<i64> {
    if let Ok(seconds) = text.parse() {
        return Ok(seconds);
    }
    if !text.chars().any(|c| c.is_ascii_digit()) {
        return Err(Error::usage(format!(
            "{text:?} is not a date; use e.g. 2026-10-01 or \"2 weeks ago\""
        )));
    }
    let mut cmd = git(repo);
    cmd.arg("rev-parse").arg(format!("--since={text}"));
    output(cmd)
        .ok()
        .and_then(|out| out.trim().strip_prefix("--max-age=")?.parse().ok())
        .ok_or_else(|| Error::usage(format!("{text:?} is not a date")))
}

/// A commit as the branch map needs it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Node {
    pub oid: String,
    pub parents: Vec<String>,
    /// Unix seconds.
    pub committed: i64,
    pub author: String,
    pub email: String,
    pub subject: String,
    /// The message after the subject, without the blank line and the trailing newlines.
    pub body: String,
}

const NODE_FORMAT: &str = "--format=%H%x1f%P%x1f%ct%x1f%aN%x1f%aE%x1f%s%x1f%b";

/// Every commit reachable from a branch, a remote branch, a tag or HEAD (which may be detached,
/// as in a CI checkout).
pub fn all_commits(repo: &Path) -> Result<Vec<Node>> {
    let mut cmd = git(repo);
    cmd.args([
        "log",
        "-z",
        NODE_FORMAT,
        "--branches",
        "--remotes",
        "--tags",
    ]);
    // No HEAD in a repository without commits.
    if resolve(repo, "HEAD").is_ok() {
        cmd.arg("HEAD");
    }
    cmd.arg("--");
    parse_nodes(&output(cmd)?)
}

/// Commits from `git log -z` with [`NODE_FORMAT`].
pub fn parse_nodes(out: &str) -> Result<Vec<Node>> {
    out.split('\0')
        .map(|record| record.strip_prefix('\n').unwrap_or(record))
        .filter(|record| !record.trim().is_empty())
        .map(|record| {
            // The body comes last, so a separator in it can't shift the other fields.
            let fields: Vec<&str> = record.splitn(7, FIELD).collect();
            let [oid, parents, committed, author, email, subject, body] = fields[..] else {
                return Err(Error::failure(format!(
                    "unexpected git log record: {record:?}"
                )));
            };
            Ok(Node {
                oid: oid.to_owned(),
                parents: parents.split_whitespace().map(str::to_owned).collect(),
                committed: committed.parse().map_err(|_| {
                    Error::failure(format!("bad time {committed:?} in commit {oid}"))
                })?,
                author: author.to_owned(),
                email: email.to_owned(),
                subject: subject.to_owned(),
                body: body.trim_end().to_owned(),
            })
        })
        .collect()
}

/// A branch, remote branch or tag and the commit it points at.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Tip {
    /// Short name: `main`, `origin/main`, `v1.0`.
    pub name: String,
    pub kind: RefKind,
    pub oid: String,
    /// The branch's upstream, e.g. `origin/main`, if it has one.
    pub upstream: Option<String>,
}

const TIP_FORMAT: &str =
    "--format=%(refname)%1f%(objectname)%1f%(*objectname)%1f%(upstream:short)%1f%(symref)";

/// Branches, remote branches and tags. Symbolic refs (`origin/HEAD`) are left out.
pub fn tips(repo: &Path) -> Result<Vec<Tip>> {
    let mut cmd = git(repo);
    cmd.args([
        "for-each-ref",
        TIP_FORMAT,
        "refs/heads",
        "refs/remotes",
        "refs/tags",
    ]);
    Ok(parse_tips(&output(cmd)?))
}

/// Refs from `git for-each-ref` with [`TIP_FORMAT`].
pub fn parse_tips(out: &str) -> Vec<Tip> {
    out.lines()
        .filter_map(|line| {
            let fields: Vec<&str> = line.split(FIELD).collect();
            let [full, oid, peeled, upstream, symref] = fields[..] else {
                return None;
            };
            if !symref.is_empty() {
                return None;
            }
            let r = classify(full);
            Some(Tip {
                name: r.name,
                kind: r.kind,
                oid: if peeled.is_empty() { oid } else { peeled }.to_owned(),
                upstream: (!upstream.is_empty()).then(|| upstream.to_owned()),
            })
        })
        .collect()
}

/// The repository's `user.email`, if set, as `.mailmap` maps it.
pub fn user_email(repo: &Path) -> Result<Option<String>> {
    let mut cmd = git(repo);
    cmd.args(["config", "--get", "user.email"]);
    let email = match cmd.output() {
        Ok(out) if out.status.success() => String::from_utf8_lossy(&out.stdout).trim().to_owned(),
        Ok(_) => return Ok(None),
        Err(e) => return Err(Error::failure(format!("can't run git: {e}"))),
    };
    if email.is_empty() {
        return Ok(None);
    }
    let mut cmd = git(repo);
    cmd.args(["check-mailmap", "--end-of-options"])
        .arg(format!("<{email}>"));
    let mapped = output(cmd)?;
    Ok(Some(mailmap_email(&mapped).unwrap_or(email)))
}

/// The email in `git check-mailmap` output: `Name <email>` or `<email>`.
fn mailmap_email(out: &str) -> Option<String> {
    let line = out.trim_end().strip_suffix('>')?;
    let start = line.rfind('<')?;
    Some(line[start + 1..].to_owned())
}

/// The branch to measure from when none is given: the local branch of the remote's default
/// (`origin/HEAD`), else `main`, else `master`, else `HEAD`.
pub fn default_branch(repo: &Path) -> Result<String> {
    let mut cmd = git(repo);
    cmd.args([
        "symbolic-ref",
        "--quiet",
        "--short",
        "refs/remotes/origin/HEAD",
    ]);
    let remote = cmd
        .output()
        .ok()
        .filter(|out| out.status.success())
        .map(|out| String::from_utf8_lossy(&out.stdout).trim().to_owned());
    let local = remote
        .as_deref()
        .and_then(|r| r.split_once('/'))
        .map(|(_, name)| name.to_owned());
    let candidates = local
        .into_iter()
        .chain(remote)
        .chain(["main".to_owned(), "master".to_owned()]);
    for name in candidates {
        if resolve(repo, &name).is_ok() {
            return Ok(name);
        }
    }
    Ok("HEAD".to_owned())
}

fn classify(full: &str) -> Ref {
    let kinds = [
        ("refs/heads/", RefKind::Branch),
        ("refs/remotes/", RefKind::Remote),
        ("refs/tags/", RefKind::Tag),
    ];
    for (prefix, kind) in kinds {
        if let Some(name) = full.strip_prefix(prefix) {
            return Ref {
                name: name.to_owned(),
                kind,
            };
        }
    }
    Ref {
        name: full.strip_prefix("refs/").unwrap_or(full).to_owned(),
        kind: RefKind::Other,
    }
}

#[cfg(test)]
mod tests;
