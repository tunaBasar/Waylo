#!/usr/bin/env python3
"""Static check: every literal /api/... path the web and mobile clients call must match a gateway Path predicate, and
the FIRST gateway route (definition order) that matches a controller path must lead to the controller's own service
(a later route never gets the request: /api/admin/orders/** once fell through to auth-service's /api/admin/** and the
admin got 403).

Template literals are cut at the first ${...}; the remaining static prefix must be matchable (a dynamic tail is
assumed to be a path segment or query). Exit code 1 and one line per unmatched path or conflicting controller path.
"""
import pathlib
import re
import sys

import yaml

ROOT = pathlib.Path(__file__).resolve().parent.parent
CLIENT_DIRS = ['frontend/src', 'mobile/src']
EXTS = {'.ts', '.tsx', '.js', '.jsx'}
LITERAL = re.compile(r"""(['"`])(/api/[^'"`\s]*)""")


def find_routes(node):
    if isinstance(node, dict):
        if isinstance(node.get('routes'), list):
            yield from node['routes']
        for v in node.values():
            yield from find_routes(v)


def gateway_patterns() -> list:
    cfg = yaml.safe_load((ROOT / 'api-gateway/src/main/resources/application.yml').read_text()) or {}
    patterns = []
    for route in find_routes(cfg):
        for pred in route.get('predicates') or []:
            if str(pred).startswith('Path='):
                patterns += [p.strip() for p in str(pred)[5:].split(',') if p.strip()]
    return patterns


# ---- controller side: the FIRST gateway route that matches a controller path must lead to the controller's own service.
# A path that matches no route is not reported here (internal endpoints are not exposed on purpose); a path whose first
# match is another service is: it silently falls through to e.g. the generic auth-service /api/admin/** route (403).
# Intentionally duplicated paths: every service exposes the shared observability-common DLT controller on the same URL,
# the gateway has one route per service that has it (kafka-dlt-*), so those prefixes are not checked.
DUPLICATED_PREFIXES = ('/api/admin/kafka-dlt',)
MAPPING = re.compile(r'@(?:[\w.]+\.)?(Request|Get|Post|Put|Patch|Delete)Mapping\s*(\((?:[^()"]|"[^"]*"|\([^()]*\))*\))?')
LITERALS = re.compile(r'"([^"]*)"')
PATH_ATTR = re.compile(r'(?:value|path)\s*=\s*(\{(?:[^{}"]|"[^"]*")*\}|"[^"]*")|^\(\s*(\{(?:[^{}"]|"[^"]*")*\}|"[^"]*")')
CLASS_DECL = re.compile(r'^[ \t]*(?:public\s+|final\s+|abstract\s+)*class\s+\w+', re.M)


def gateway_routes() -> list:
    """[(route id, service name from lb://uri, [path patterns])] in definition order."""
    cfg = yaml.safe_load((ROOT / 'api-gateway/src/main/resources/application.yml').read_text()) or {}
    routes = []
    for route in find_routes(cfg):
        patterns = []
        for pred in route.get('predicates') or []:
            if str(pred).startswith('Path='):
                patterns += [p.strip() for p in str(pred)[5:].split(',') if p.strip()]
        uri = str(route.get('uri') or '')
        routes.append((str(route.get('id')), uri.split('://', 1)[-1], patterns))
    return routes


def first_route(path: str, routes: list):
    """The first route (definition order) with a Path predicate matching the path, or None."""
    for rid, service, patterns in routes:
        if any(to_regex(p, False).match(path) for p in patterns):
            return rid, service
    return None


def mapping_paths(annotation: str) -> list:
    """The literal paths of one mapping annotation text, e.g. '("/a")', '(value = {"/a", "/b"}, method = ...)' or ''."""
    if not annotation:
        return ['']
    m = PATH_ATTR.search(annotation)
    if not m:
        return ['']
    return LITERALS.findall(m.group(1) or m.group(2)) or ['']


def controller_paths(source: str) -> list:
    """Full request paths (class prefix + method path, {vars} replaced by 'x') of a Spring controller source."""
    if '@RestController' not in source and '@Controller' not in source:
        return []
    decl = CLASS_DECL.search(source)
    head = source[:decl.start()] if decl else source
    prefixes = ['']
    for m in MAPPING.finditer(head):
        if m.group(1) == 'Request':
            prefixes = mapping_paths(m.group(2) or '')
    body = source[len(head):]
    paths = []
    for m in MAPPING.finditer(body):
        for p in mapping_paths(m.group(2) or ''):
            for prefix in prefixes:
                paths.append(prefix + p)
    return [re.sub(r'\{[^}]*\}', 'x', p) for p in paths if p.startswith('/')]


def iter_controller_paths(root: pathlib.Path, services: set):
    """(module name, file, full path) of every controller path of the gateway's service modules."""
    for module in sorted(p for p in root.iterdir() if p.is_dir() and p.name in services):
        src = module / 'src/main/java'
        for f in sorted(src.rglob('*.java')) if src.exists() else []:
            for path in controller_paths(f.read_text(errors='ignore')):
                yield module.name, f, path


def controller_conflicts(root: pathlib.Path = ROOT, routes: list = None) -> list:
    """[(file, path, owning service, first matching route id, its service)] where the first match is another service."""
    routes = routes if routes is not None else gateway_routes()
    problems = []
    for module, f, path in iter_controller_paths(root, {service for _, service, _ in routes}):
        if not path.startswith('/api/') or path.startswith(DUPLICATED_PREFIXES):
            continue
        hit = first_route(path, routes)
        if hit and hit[1] != module:
            problems.append((str(f.relative_to(root)), path, module, hit[0], hit[1]))
    return problems


def to_regex(pattern: str, prefix_mode: bool) -> re.Pattern:
    out = ''
    i = 0
    while i < len(pattern):
        if pattern.startswith('/**', i):
            out += '(?:/.*)?'
            i += 3
        elif pattern[i] == '*':
            out += '[^/]*'
            i += 1
        else:
            out += re.escape(pattern[i])
            i += 1
    return re.compile(out + '$')


def matches(path: str, dynamic: bool, regexes: list, patterns: list) -> bool:
    if any(r.match(path) for r in regexes):
        return True
    if dynamic:
        # Static prefix of a template: accept when a pattern could match a continuation of it.
        base = path.rstrip('/')
        for p in patterns:
            lit = re.split(r'\*', p, maxsplit=1)[0]
            if lit.startswith(path) or path.startswith(lit) and p.endswith('**') or lit.startswith(base + '/'):
                return True
            if any(r.match(base + '/x') or r.match(base + '/x/y') for r in regexes):
                return True
    return False


def main() -> int:
    patterns = gateway_patterns()
    regexes = [to_regex(p, False) for p in patterns]
    problems = []
    for d in CLIENT_DIRS:
        for f in sorted((ROOT / d).rglob('*')):
            if f.suffix not in EXTS or not f.is_file():
                continue
            for n, line in enumerate(f.read_text(errors='ignore').splitlines(), 1):
                for m in LITERAL.finditer(line):
                    raw = m.group(2)
                    dynamic = '${' in raw
                    path = raw.split('${', 1)[0]
                    path = re.split(r'[?#]', path, maxsplit=1)[0]
                    if not matches(path, dynamic, regexes, patterns):
                        problems.append(f'{f.relative_to(ROOT)}:{n}: {raw} matches no gateway Path predicate')
    for p in problems:
        print(p)
    conflicts = controller_conflicts()
    scanned = sum(1 for _ in iter_controller_paths(ROOT, {s for _, s, _ in gateway_routes()}))
    for f, path, owner, rid, target in conflicts:
        print(f'{f}: {path} belongs to {owner} but the first matching gateway route is {rid} ({target})')
    print(f'check-gateway-routes: {len(problems)} problem(s), {len(conflicts)} controller route conflict(s) in {scanned} controller paths, {len(patterns)} gateway patterns')
    return 1 if problems or conflicts else 0


if __name__ == '__main__':
    sys.exit(main())
