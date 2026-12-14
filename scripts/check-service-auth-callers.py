#!/usr/bin/env python3
"""Static check: every Feign call to another service's /internal path must be allowed by that service's allowlist.

A receiver only accepts signed service calls on /internal paths listed in `service-auth.routes` of its
application.yml, and only from the callers listed there ("any other /internal path fails closed"). A new Feign
client whose caller is missing from that list compiles, passes every unit test and is rejected at runtime
("caller X not allowed on /internal/..."). Found live on 2026-12-14 (package-booking -> auth-service
/internal/organizations for the D118 creator name).

For each module, every @FeignClient(name = "<service>") interface is read: the class-level `path` plus each
method mapping gives the called path. For paths under /internal, the receiving module's routes are searched for
the longest matching path prefix; the calling module must be in its callers.

Exit code 1 and one line per problem; the last line is the summary.
"""
import pathlib
import re
import sys

import yaml

ROOT = pathlib.Path(__file__).resolve().parent.parent
FEIGN = re.compile(r'@FeignClient\s*\(([^)]*)\)', re.S)
ATTR = lambda name: re.compile(name + r'\s*=\s*"([^"]*)"')
METHOD_MAPPING = re.compile(r'@(?:Get|Post|Put|Delete|Patch|Request)Mapping\s*\(\s*(?:value\s*=\s*|path\s*=\s*)?"([^"]*)"')


def routes_of(module: str):
    app = ROOT / module / 'src/main/resources/application.yml'
    if not app.exists():
        return None
    found = []
    for doc in yaml.safe_load_all(app.read_text(encoding='utf-8')):
        if not isinstance(doc, dict):
            continue
        stack = [doc]
        while stack:
            node = stack.pop()
            if isinstance(node, dict):
                sa = node.get('service-auth')
                if isinstance(sa, dict) and isinstance(sa.get('routes'), list):
                    found.extend(r for r in sa['routes'] if isinstance(r, dict))
                stack.extend(v for v in node.values() if isinstance(v, (dict, list)))
            elif isinstance(node, list):
                stack.extend(v for v in node if isinstance(v, (dict, list)))
    return found


def main() -> int:
    problems = []
    checked = 0
    for path in sorted(ROOT.glob('*/src/main/java/**/*.java')):
        src = path.read_text(encoding='utf-8')
        m = FEIGN.search(src)
        if not m:
            continue
        caller = path.relative_to(ROOT).parts[0]
        name_m = ATTR('name').search(m.group(1)) or ATTR('value').search(m.group(1))
        if not name_m:
            continue
        target = name_m.group(1)
        base_m = ATTR('path').search(m.group(1))
        base = base_m.group(1) if base_m else ''
        body = src[m.end():]
        for mm in METHOD_MAPPING.finditer(body):
            full = '/' + '/'.join(p for p in (base + '/' + mm.group(1)).split('/') if p)
            if not full.startswith('/internal'):
                continue
            routes = routes_of(target)
            if routes is None:
                continue
            checked += 1
            matches = [r for r in routes if full == r.get('path') or full.startswith(str(r.get('path', '')).rstrip('/') + '/')]
            if not matches:
                problems.append(f'{path.relative_to(ROOT)}: {caller} calls {target} {full} but {target} has no service-auth route for it')
                continue
            best = max(matches, key=lambda r: len(str(r.get('path', ''))))
            if caller not in (best.get('callers') or []):
                problems.append(f'{path.relative_to(ROOT)}: {caller} calls {target} {full} but is not in the callers of {best.get("path")}')
    for p in problems:
        print(p)
    print(f'check-service-auth-callers: {len(problems)} problem(s) in {checked} internal Feign call(s)')
    return 1 if problems else 0


if __name__ == '__main__':
    sys.exit(main())
