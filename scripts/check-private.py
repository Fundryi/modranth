import re
import subprocess
import sys

PLACEHOLDERS = {"you", "me", "user", "username", "name", "example", "public", "default", "runner", "runneradmin"}
NOREPLY = ("@users.noreply.github.com", "noreply@github.com")
NOT_A_MAIL = (*NOREPLY, "git@github.com", "@example.com", "@example.org", ".png", ".webp", ".svg", ".js", ".ts")

LOCAL_FOLDER = re.compile(
    r"(?:\b[A-Za-z]:[\\/]{1,4}Users[\\/]{1,4}|(?<![\w.])/(?:home|Users)/)([A-Za-z0-9_][\w.-]*)(?![\w.-])", re.I
)
OTHER_DRIVE = re.compile(r"(?<![A-Za-z0-9])[ABD-Z]:(?:\\{1,2}|/)[\w.-]{2,}[\\/]{1,2}[\w.-]{2,}")
MAIL = re.compile(r"[A-Za-z0-9][\w.+-]*@(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}")
KEY = re.compile(
    r"gh[opsur]_[A-Za-z0-9]{30,}|github_pat_\w{40,}|mr[ap]_[A-Za-z0-9]{20,}|npm_[A-Za-z0-9]{36}"
    r"|\b(?:AKIA|ASIA)[A-Z0-9]{16}\b|\bAIza[\w-]{35}|\bsk-[\w-]{20,}|\bxox[abprs]-[\w-]{10,}"
    r"|\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\.|-----BEGIN (?:[A-Z]+ )*PRIVATE KEY"
)


def git(*arguments):
    return subprocess.run(["git", *arguments], check=True, capture_output=True).stdout


def problems(text):
    for match in LOCAL_FOLDER.finditer(text):
        if match[1].lower() not in PLACEHOLDERS:
            yield match.start(), "local path", match[0]
    for match in OTHER_DRIVE.finditer(text):
        yield match.start(), "local path", match[0]
    for match in MAIL.finditer(text):
        if not match[0].lower().endswith(NOT_A_MAIL):
            yield match.start(), "mail address", match[0]
    for match in KEY.finditer(text):
        yield match.start(), "key or token", match[0][:8] + "..."


def check_files():
    root = git("rev-parse", "--show-toplevel").decode().strip()
    for name in filter(None, git("-C", root, "ls-files", "-z").decode().split("\0")):
        try:
            with open(f"{root}/{name}", "rb") as file:
                text = file.read().decode("utf-8", "replace")
        except FileNotFoundError:
            continue
        for start, reason, found in problems(text):
            yield f"{name}:{text.count(chr(10), 0, start) + 1}: {reason}: {found}"


def branch_commits():
    if git("rev-parse", "--is-shallow-repository").strip() == b"true":
        sys.exit("The history is missing. Run 'git fetch --unshallow' (in a workflow: 'fetch-depth: 0') and try again.")
    known = subprocess.run(["git", "rev-parse", "-q", "--verify", "origin/main"], capture_output=True).returncode == 0
    commits = git("rev-list", "--no-merges", "HEAD", *(["^origin/main"] if known else [])).decode().split()
    return commits or git("rev-list", "-1", "HEAD").decode().split()


def check_commits(commits):
    for commit in commits:
        text = git("show", "-s", "--format=%an <%ae>%n%cn <%ce>%n%B", commit).decode("utf-8", "replace")
        for reason, found in dict.fromkeys((reason, found) for _, reason, found in problems(text)):
            yield f"commit {commit[:8]}: {reason}: {found}"


def main():
    commits = branch_commits()
    found = [*check_files(), *check_commits(commits)]
    for line in found:
        print(line)
    print(f"Checked the tracked files and {len(commits)} commits: {len(found)} problems.")
    if found:
        print("Remove them. For the mail address of a commit, use the noreply address from your GitHub mail settings.")
    return 1 if found else 0


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.exit(main())
