"""--keep / --remove <tag> for the live acceptance scripts (one helper, every script the same way).

  python3 scripts/test-car-return.py --keep       # runs, leaves the data, prints the tag and the accounts file
  python3 scripts/test-car-return.py --remove TAG # removes what that run left (same cleanup as a normal run)

What a run leaves is the content of the cleanup lists of the script and of its helper modules (users, orgs, orders...).
--keep writes them, with the accounts (passwords included), to notes/tools/keep/<script>-<tag>.json, mode 0600, git-ignored
with notes/. --remove loads that file back into the same lists and calls the script's own cleanup().
"""
import json
import os
import pathlib
import secrets
import subprocess
import sys
import types

ROOT = pathlib.Path(__file__).resolve().parent.parent


def _main_repo():
    """The main checkout (worktrees share it), so a run kept in one worktree can be removed from another."""
    try:
        common = subprocess.run(['git', '-C', str(ROOT), 'rev-parse', '--git-common-dir'], capture_output=True, text=True, check=True).stdout.strip()
        return (ROOT / common).resolve().parent
    except (OSError, subprocess.CalledProcessError):
        return ROOT


DIR = _main_repo() / 'notes' / 'tools' / 'keep'


def _arg(name):
    if name in sys.argv:
        i = sys.argv.index(name)
        return sys.argv[i + 1] if i + 1 < len(sys.argv) and not sys.argv[i + 1].startswith('--') else ''
    return None


KEEP = _arg('--keep') is not None
REMOVE = _arg('--remove')


def _plain(v):
    try:
        json.dumps(v)
        return True
    except (TypeError, ValueError):
        return False


def _lists(modules):
    """name -> list/dict of every listed module whose values are JSON (the cleanup lists)."""
    out = {}
    for label, m in modules.items():
        src = m if isinstance(m, dict) else vars(m)
        for k, v in src.items():
            if k.startswith('_') or not isinstance(v, (list, dict)) or isinstance(v, types.ModuleType):
                continue
            if v and _plain(v):
                out[f'{label}.{k}'] = v
    return out


def save(script, modules, accounts):
    """After a --keep run: write the lists and the accounts, print the tag."""
    tag = secrets.token_hex(3)
    DIR.mkdir(parents=True, exist_ok=True)
    p = DIR / f'{pathlib.Path(script).stem}-{tag}.json'
    p.write_text(json.dumps({'lists': _lists(modules), 'accounts': accounts}, ensure_ascii=False, indent=1))
    os.chmod(p, 0o600)
    print(f'\nKEPT: data left on the stack. Accounts and ids: {p}')
    for role, acc in (accounts or {}).items():
        print(f'  {role}: {acc[0] if isinstance(acc, (list, tuple)) else acc}')
    print(f'Remove with: python3 scripts/{pathlib.Path(script).name} --remove {tag}')


def restore(script, modules):
    """For --remove TAG: put the saved lists back into the modules (in place), the caller then runs its cleanup."""
    p = DIR / f'{pathlib.Path(script).stem}-{REMOVE}.json'
    if not REMOVE or not p.exists():
        sys.exit(f'no kept run {REMOVE!r} for {pathlib.Path(script).name} in {DIR}')
    saved = json.loads(p.read_text())['lists']
    for key, v in saved.items():
        label, name = key.split('.', 1)
        m = modules[label]
        src = m if isinstance(m, dict) else vars(m)
        cur = src.get(name)
        if isinstance(cur, list):
            cur[:] = v
        elif isinstance(cur, dict):
            cur.clear()
            cur.update(v)
        else:
            src[name] = v
    return p


def done(p):
    p.unlink(missing_ok=True)
    print(f'removed the data of {p.name}')
