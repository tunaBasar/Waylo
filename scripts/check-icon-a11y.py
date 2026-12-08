#!/usr/bin/env python3
"""Static check (WCAG 2.2 1.1.1 / 4.1.2): every Material Symbols icon in frontend/src must be hidden from screen readers or
named. The icon font renders ligature NAMES as text ("hotel", "logout", "expand_more"), so an icon element that is
neither

  - aria-hidden="true"   (decorative: text or a labelled control sits next to it), nor
  - role="img" with an aria-label   (an icon that alone carries meaning)

is read aloud as a word. Icon-only buttons and links get their name from an aria-label on the control, with the icon span
inside it aria-hidden.

The check reads the source, finds every JSX opening tag (strings and {...} expressions are skipped over, so a '>' inside
an arrow function or a template literal does not end a tag) and fails for each tag that mentions material-symbols-outlined
(or -rounded / -sharp) without one of the two forms. The class name anywhere else (a constant, a helper) also fails, because
the tag around it can no longer be checked.

Exit code 1 and one line per problem. Run: python3 scripts/check-icon-a11y.py
"""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / 'frontend' / 'src'
EXTS = {'.ts', '.tsx', '.js', '.jsx'}
ICON = re.compile(r'material-symbols-(?:outlined|rounded|sharp)')
TAG_START = re.compile(r'<([A-Za-z][\w.]*)')
HIDDEN = re.compile(r'\baria-hidden(?:\s*=\s*(?:"true"|\'true\'|\{\s*true\s*\}))?(?=[\s/>])')
ROLE_IMG = re.compile(r'\brole\s*=\s*(?:"img"|\'img\')')
LABEL = re.compile(r'\baria-label\s*=\s*(?:"[^"]+"|\'[^\']+\'|\{)')


def jsx_tags(src: str):
    """(offset, tag name, opening tag text) of every JSX opening tag in src. Candidates whose end cannot be found (a
    comparison or a generic that is not a tag) are skipped."""
    for m in TAG_START.finditer(src):
        i = m.end()
        depth = 0
        quote = None
        end = None
        while i < len(src):
            c = src[i]
            if quote:
                if c == '\\':
                    i += 2
                    continue
                if c == quote:
                    quote = None
            elif c in '"\'`':
                quote = c
            elif c == '{':
                depth += 1
            elif c == '}':
                depth -= 1
            elif c == '>' and depth == 0:
                end = i
                break
            elif c == '<' and depth == 0:
                break
            i += 1
        if end is not None:
            yield m.start(), m.group(1), src[m.start():end + 1]


def tag_ok(tag: str) -> bool:
    """True when the icon tag is decorative (aria-hidden) or an image with a name (role="img" + aria-label)."""
    return bool(HIDDEN.search(tag)) or (bool(ROLE_IMG.search(tag)) and bool(LABEL.search(tag)))


def problems_in(src: str):
    """[(line number, message)] for one source text."""
    problems = []
    in_tags = 0
    for offset, name, tag in jsx_tags(src):
        icons = len(ICON.findall(tag))
        if not icons:
            continue
        in_tags += icons
        if not tag_ok(tag):
            line = src.count('\n', 0, offset) + 1
            problems.append((line, f'<{name}> icon has neither aria-hidden="true" nor role="img" with aria-label: {" ".join(tag.split())[:110]}'))
    outside = len(ICON.findall(src)) - in_tags
    if outside > 0:
        first = ICON.search(src)
        line = src.count('\n', 0, first.start()) + 1 if first else 1
        problems.append((line, f'{outside} material-symbols class name(s) outside a JSX tag, the icon element cannot be checked'))
    return problems


def main() -> int:
    total = 0
    found = 0
    files = 0
    for f in sorted(SRC.rglob('*')):
        if f.suffix not in EXTS or not f.is_file():
            continue
        src = f.read_text(errors='ignore')
        if not ICON.search(src):
            continue
        files += 1
        total += len(ICON.findall(src))
        for line, message in problems_in(src):
            found += 1
            print(f'{f.relative_to(ROOT)}:{line}: {message}')
    print(f'check-icon-a11y: {found} problem(s), {total} icon class name(s) in {files} file(s)')
    return 1 if found else 0


if __name__ == '__main__':
    sys.exit(main())
