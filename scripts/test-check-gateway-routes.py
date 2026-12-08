#!/usr/bin/env python3
"""Offline unit test for the controller side of check-gateway-routes.py: the FIRST gateway route that matches a controller
path must lead to the controller's own service (the /api/admin/orders/{id}/airline-cancel bug of 08.12).

Run: python3 scripts/test-check-gateway-routes.py
"""
import importlib.util
import os
import pathlib
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('check_gateway_routes', os.path.join(HERE, 'check-gateway-routes.py'))
chk = importlib.util.module_from_spec(spec)
spec.loader.exec_module(chk)

BUGGY = [
    ('package-booking-service', 'package-booking-service', ['/api/orders/**', '/api/admin/orders']),
    ('kafka-dlt-crm', 'crm-service', ['/api/admin/kafka-dlt', '/api/admin/kafka-dlt/replay']),
    ('auth-service', 'auth-service', ['/api/auth/**', '/api/admin/**']),
]
FIXED = [(BUGGY[0][0], BUGGY[0][1], BUGGY[0][2] + ['/api/admin/orders/**'])] + BUGGY[1:]

CONTROLLER = '''
package x;
@RestController
@RequestMapping("/api/admin/orders")
public class AdminOrderController {
    @GetMapping
    public Object list() { return null; }
    @PostMapping("/{id}/airline-cancel")
    public Object cancel() { return null; }
    @GetMapping(value = {"/{id}", "/{id}/detail"}, produces = "application/json")
    public Object get() { return null; }
    @RequestMapping(path = "/search", method = RequestMethod.GET)
    public Object search() { return null; }
}
'''


class FirstMatch(unittest.TestCase):
    def test_first_route_follows_definition_order(self):
        self.assertEqual(chk.first_route('/api/admin/orders', BUGGY), ('package-booking-service', 'package-booking-service'))
        self.assertEqual(chk.first_route('/api/admin/orders/x/airline-cancel', BUGGY), ('auth-service', 'auth-service'))
        self.assertEqual(chk.first_route('/api/admin/orders/x/airline-cancel', FIXED), ('package-booking-service', 'package-booking-service'))
        self.assertIsNone(chk.first_route('/internal/hold', BUGGY))


class ControllerPaths(unittest.TestCase):
    def test_class_prefix_method_paths_arrays_and_variables(self):
        self.assertEqual(sorted(chk.controller_paths(CONTROLLER)), sorted([
            '/api/admin/orders', '/api/admin/orders/x/airline-cancel', '/api/admin/orders/x', '/api/admin/orders/x/detail',
            '/api/admin/orders/search']))

    def test_sources_that_are_not_controllers_give_nothing(self):
        self.assertEqual(chk.controller_paths('public class Service { @GetMapping("/api/x") void a() {} }'), [])

    def test_method_only_mapping_without_class_prefix(self):
        src = '@RestController\nclass C {\n @PostMapping("/api/pricing/preview") Object p() { return null; }\n @DeleteMapping("/api/me/{id}") void d() {}\n}'
        self.assertEqual(chk.controller_paths(src), ['/api/pricing/preview', '/api/me/x'])


class FullyQualified(unittest.TestCase):
    def test_fully_qualified_annotations_are_scanned(self):
        src = ('@RestController\n@org.springframework.web.bind.annotation.RequestMapping("/api/admin/orders")\n'
               'class C {\n @org.springframework.web.bind.annotation.PostMapping("/{id}/airline-cancel")\n Object c() { return null; }\n}')
        self.assertEqual(sorted(chk.controller_paths(src)), ['/api/admin/orders/x/airline-cancel'])

    def test_real_admin_order_controller_with_the_old_routes(self):
        f = chk.ROOT / 'package-booking-service/src/main/java/com/waylo/packagebookingservice/controller/AdminOrderController.java'
        paths = chk.controller_paths(f.read_text())
        self.assertTrue(any(p.endswith('/airline-cancel') for p in paths), paths)
        for p in paths:
            if p.endswith('/airline-cancel'):
                self.assertEqual(chk.first_route(p, BUGGY), ('auth-service', 'auth-service'))
                self.assertEqual(chk.first_route(p, FIXED), ('package-booking-service', 'package-booking-service'))


class Conflicts(unittest.TestCase):
    def tree(self, routes):
        with tempfile.TemporaryDirectory() as tmp:
            root = pathlib.Path(tmp)
            for service, source in (('package-booking-service', CONTROLLER),
                                    ('crm-service', CONTROLLER.replace('/api/admin/orders', '/api/admin/kafka-dlt'))):
                d = root / service / 'src/main/java/x'
                d.mkdir(parents=True)
                (d / 'Controller.java').write_text(source)
            return chk.controller_conflicts(root, routes)

    def test_the_08_12_bug_is_reported(self):
        found = self.tree(BUGGY)
        paths = {c[1] for c in found}
        self.assertIn('/api/admin/orders/x/airline-cancel', paths)
        self.assertIn('/api/admin/orders/x', paths)
        self.assertNotIn('/api/admin/orders', paths)  # the exact path was always routed right
        for f, path, owner, rid, target in found:
            self.assertEqual((owner, rid, target), ('package-booking-service', 'auth-service', 'auth-service'))

    def test_fixed_routes_have_no_conflict(self):
        self.assertEqual(self.tree(FIXED), [])

    def test_duplicated_kafka_dlt_paths_are_allowed(self):
        # the crm-service copy of the controller sits on /api/admin/kafka-dlt/**; the first match is the crm route: no
        # conflict, and a service whose route comes later would still be skipped by the allow-list
        self.assertEqual([c for c in self.tree(BUGGY) if c[1].startswith('/api/admin/kafka-dlt')], [])
        self.assertEqual(chk.DUPLICATED_PREFIXES, ('/api/admin/kafka-dlt',))


class RealRepository(unittest.TestCase):
    def test_the_real_gateway_has_the_orders_wildcard_and_no_conflict(self):
        routes = chk.gateway_routes()
        self.assertEqual(chk.first_route('/api/admin/orders/x/airline-cancel', routes), ('package-booking-service', 'package-booking-service'))
        self.assertEqual(chk.controller_conflicts(chk.ROOT, routes), [])

    def test_the_scan_really_finds_controllers(self):
        total = 0
        for module in chk.ROOT.iterdir():
            src = module / 'src/main/java'
            if src.is_dir():
                for f in src.rglob('*.java'):
                    total += len(chk.controller_paths(f.read_text(errors='ignore')))
        self.assertGreater(total, 100)


if __name__ == '__main__':
    unittest.main()
