use super::*;
use crate::test_support::{self, TempDir, commit_file};

#[test]
fn parses_tips() {
    let out = "refs/heads/main\x1fc1\x1f\x1forigin/main\x1f\n\
               refs/remotes/origin/main\x1fc1\x1f\x1f\x1f\n\
               refs/remotes/origin/HEAD\x1fc1\x1f\x1f\x1frefs/remotes/origin/main\n\
               refs/tags/v1.0\x1ft1\x1fc0\x1f\x1f\n\
               refs/stash\x1fs1\x1f\x1f\x1f\n";
    let got: Vec<_> = parse_tips(out)
        .into_iter()
        .map(|t| (t.name, t.kind, t.oid, t.upstream))
        .collect();
    let tip = |name: &str, kind, oid: &str, upstream: Option<&str>| {
        (
            name.to_owned(),
            kind,
            oid.to_owned(),
            upstream.map(str::to_owned),
        )
    };
    assert_eq!(
        got,
        [
            tip("main", RefKind::Branch, "c1", Some("origin/main")),
            tip("origin/main", RefKind::Remote, "c1", None),
            tip("v1.0", RefKind::Tag, "c0", None),
            tip("stash", RefKind::Other, "s1", None),
        ]
    );
}

#[test]
fn authors_follow_the_mailmap() {
    let tmp = TempDir::new();
    let d = &tmp.0;
    test_support::git(d, &["init", "-q", "-b", "main"]);
    commit_file(
        d,
        ".mailmap",
        "Ada Lovelace <ada@example.com>\nAda Lovelace <ada@example.com> <ada@old.example>\n",
        "map",
    );
    std::fs::write(d.join("a"), "1").unwrap();
    test_support::git(d, &["add", "a"]);
    test_support::git(
        d,
        &[
            "-c",
            "user.email=ada@old.example",
            "commit",
            "-q",
            "-m",
            "old",
        ],
    );
    let people: Vec<_> = all_commits(d)
        .unwrap()
        .into_iter()
        .map(|n| (n.author, n.email))
        .collect();
    let ada = ("Ada Lovelace".to_owned(), "ada@example.com".to_owned());
    assert_eq!(people, [ada.clone(), ada]);

    test_support::git(d, &["config", "user.email", "ada@old.example"]);
    assert_eq!(user_email(d).unwrap().as_deref(), Some("ada@example.com"));
    test_support::git(d, &["config", "user.email", "bob@example.com"]);
    assert_eq!(user_email(d).unwrap().as_deref(), Some("bob@example.com"));
}

#[test]
fn reads_check_mailmap_output() {
    assert_eq!(mailmap_email("A B <a@b>\n").as_deref(), Some("a@b"));
    assert_eq!(mailmap_email("<a@b>\n").as_deref(), Some("a@b"));
    assert_eq!(mailmap_email(""), None);
}
