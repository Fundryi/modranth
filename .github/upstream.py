import json
import pathlib
import re
import subprocess
import sys
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]
REPO = 'Fundryi/modranth'
EXTRAS = 'creeperkatze/modrinth-extras'
APP_VERSION = 'https://launcher-files.modrinth.com/updates.json'
LABEL = 'upstream'
VERSION = r'\d+(?:\.\d+)+'


def gh(*arguments, text=None):
    result = subprocess.run(['gh', *arguments], input=text, capture_output=True, text=True, encoding='utf8')
    if result.returncode:
        sys.exit(f'gh {" ".join(arguments[:2])}: {result.stderr.strip()}')
    return result.stdout


def api(path):
    return json.loads(gh('api', path))


def numbers(version):
    return tuple(map(int, version.split('.')))


def newest(versions):
    return max(versions, key=numbers)


def reported(name, issues):
    titles = (re.fullmatch(rf'{re.escape(name)} ({VERSION})', issue['title']) for issue in issues)
    return [title[1] for title in titles if title]


def app_issue(issues):
    with urllib.request.urlopen(APP_VERSION, timeout=30) as answer:
        version = json.load(answer)['version']
    if not re.fullmatch(VERSION, version):
        sys.exit(f'The Modrinth App names a version this script cannot read: {version!r}')
    checked = {v for file in (ROOT / 'web/modules').rglob('manifest.json') for v in json.loads(file.read_text('utf8'))['verifiedOn']}
    if numbers(version) <= numbers(newest([*checked, *reported('Modrinth App', issues)])):
        return None
    return f'Modrinth App {version}', '\n\n'.join([
        f'The Modrinth App {version} is out. Modranth was last checked with {newest(checked)}.',
        'If something a feature needs has changed, that feature switches itself off and everything else keeps running.',
        f'[What is new](https://github.com/modrinth/code/releases/tag/v{version})',
    ])


def taken_over():
    ours, files = None, {}
    for line in (ROOT / 'NOTICE').read_text('utf8').splitlines():
        if re.match(r'web/\S+$', line):
            ours = line
        elif match := re.match(r'\s+From: (\S+)$', line):
            files.setdefault(match[1], []).append(ours)
    return files


def extras_issue(issues):
    notice = (ROOT / 'NOTICE').read_text('utf8')
    base = re.search(rf'\(version ({VERSION})\)', notice)[1]
    tags = [r['tag_name'].removeprefix('v') for r in api(f'repos/{EXTRAS}/releases?per_page=30') if not r['prerelease']]
    version = newest([tag for tag in tags if re.fullmatch(VERSION, tag)])
    last = newest([base, *reported('modrinth-extras', issues)])
    if numbers(version) <= numbers(last):
        return None
    changed = api(f'repos/{EXTRAS}/compare/v{last}...v{version}')['files']
    ours = taken_over()
    names = sorted({name for file in changed for name in (file['filename'], file.get('previous_filename')) if name in ours})
    added = sorted(file['filename'] for file in changed if file['status'] == 'added' and re.fullmatch(r'src/(?!locales/|public/_locales/)[\w./-]+', file['filename']))
    parts = [f'modrinth-extras {version} is out. Modranth was last compared with {last}.']
    if names:
        parts.append('**It changes files that parts of Modranth come from:**\n\n' + '\n'.join(f'- `{name}`, ours: {", ".join(f"`{own}`" for own in ours[name])}' for name in names))
    else:
        parts.append('**It changes none of the files that parts of Modranth come from.**')
    if added:
        parts.append('New files there:\n\n' + '\n'.join(f'- `{name}`' for name in added))
    if len(changed) >= 300:
        parts.append('GitHub lists only the first 300 changed files, so something may be missing here.')
    parts.append(f'[What is new](https://github.com/{EXTRAS}/releases/tag/v{version}), [all changes](https://github.com/{EXTRAS}/compare/v{last}...v{version})')
    return f'modrinth-extras {version}', '\n\n'.join(parts)


def main():
    issues = api(f'repos/{REPO}/issues?labels={LABEL}&state=all&per_page=100')
    found = [issue for issue in (app_issue(issues), extras_issue(issues)) if issue]
    for title, body in found:
        print(f'{title}\n\n{body}\n')
        if '--create' in sys.argv[1:]:
            print(gh('issue', 'create', '--repo', REPO, '--title', title, '--label', LABEL, '--assignee', REPO.split('/')[0], '--body-file', '-', text=body))
    if not found:
        print('Nothing new.')


if __name__ == '__main__':
    main()
