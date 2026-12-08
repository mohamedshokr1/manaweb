#!/usr/bin/env python3
"""Create one commit on GitHub from the working tree using the Git Data API.

The environment manages shell git remotes, so commits are written through the
API instead of `git push`.
"""
import base64
import json
import os
import sys
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOKEN = open(os.environ["GITHUB_TOKEN_FILE"]).read().strip()
API = "https://api.github.com"
REPO = os.environ.get("GITHUB_REPO", "mohamedshokr1/dawak")
SKIP_DIRS = {".git", "dist", "node_modules", "__pycache__"}


def call(method, path, payload=None):
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(API + path, data=data, method=method)
    req.add_header("Authorization", "Bearer " + TOKEN)
    req.add_header("Accept", "application/vnd.github+json")
    req.add_header("Content-Type", "application/json")
    with urllib.request.urlopen(req, timeout=60) as res:
        body = res.read().decode()
    return json.loads(body) if body else {}


def collect():
    files = []
    for base, dirs, names in os.walk(ROOT):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
        for name in names:
            full = os.path.join(base, name)
            files.append((os.path.relpath(full, ROOT), full))
    return sorted(files)


def main():
    message = sys.argv[1] if len(sys.argv) > 1 else "Update"
    user = call("GET", "/user")
    author = {
        "name": os.environ.get("GIT_AUTHOR_NAME", "Mohamed Shoukry"),
        "email": os.environ.get("GIT_AUTHOR_EMAIL", f"{user['id']}+{user['login']}@users.noreply.github.com"),
    }
    print("account", user["login"], user["id"], "->", author["email"])

    try:
        call("GET", f"/repos/{REPO}")
        print("repo exists")
    except urllib.error.HTTPError as err:
        if err.code != 404:
            raise
        call("POST", "/user/repos", {
            "name": REPO.split("/")[1],
            "private": False,
            "description": "Arabic-first medicine price comparison and cheaper alternatives for Egypt",
            "has_issues": True,
            "has_wiki": False,
        })
        print("created repo")

    try:
        head = call("GET", f"/repos/{REPO}/git/ref/heads/main")["object"]["sha"]
    except urllib.error.HTTPError as err:
        if err.code not in (404, 409):
            raise
        head = None

    if head is None:
        # An empty repository rejects blob/tree calls, so seed it with one file.
        seed = base64.b64encode(open(os.path.join(ROOT, "README.md"), "rb").read()).decode()
        call("PUT", f"/repos/{REPO}/contents/README.md", {
            "message": "Add project README",
            "content": seed,
            "author": author,
            "committer": author,
        })
        head = call("GET", f"/repos/{REPO}/git/ref/heads/main")["object"]["sha"]
        print("seeded README, head", head[:8])

    tree = []
    for rel, full in collect():
        with open(full, "rb") as fh:
            raw = fh.read()
        blob = call("POST", f"/repos/{REPO}/git/blobs", {
            "content": base64.b64encode(raw).decode(),
            "encoding": "base64",
        })
        tree.append({"path": rel, "mode": "100644", "type": "blob", "sha": blob["sha"]})
        print("blob", rel, blob["sha"][:8])

    new_tree = call("POST", f"/repos/{REPO}/git/trees", {"tree": tree})
    commit = call("POST", f"/repos/{REPO}/git/commits", {
        "message": message,
        "tree": new_tree["sha"],
        "parents": [head],
        "author": author,
        "committer": author,
    })
    call("PATCH", f"/repos/{REPO}/git/refs/heads/main", {"sha": commit["sha"], "force": True})
    print("commit", commit["sha"])
    print("pushed https://github.com/" + REPO)


if __name__ == "__main__":
    main()
