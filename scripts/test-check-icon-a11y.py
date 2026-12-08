#!/usr/bin/env python3
"""Offline unit test for check-icon-a11y.py: a Material Symbols icon must be aria-hidden (decorative) or role="img" with an
aria-label, anything else is read aloud as its ligature name ("hotel", "logout"). Includes the real frontend/src tree.

Run: python3 scripts/test-check-icon-a11y.py
"""
import importlib.util
import os
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('check_icon_a11y', os.path.join(HERE, 'check-icon-a11y.py'))
chk = importlib.util.module_from_spec(spec)
spec.loader.exec_module(chk)


def lines(src):
    return [n for n, _ in chk.problems_in(src)]


class Decorative(unittest.TestCase):
    def test_aria_hidden_icon_passes(self):
        self.assertEqual(chk.problems_in('<span className="material-symbols-outlined text-[18px]" aria-hidden="true">hotel</span>'), [])
        self.assertEqual(chk.problems_in('<span aria-hidden="true" className="material-symbols-outlined">hotel</span>'), [])
        self.assertEqual(chk.problems_in("<span aria-hidden='true' className='material-symbols-outlined'>hotel</span>"), [])
        self.assertEqual(chk.problems_in('<span aria-hidden className="material-symbols-outlined">hotel</span>'), [])
        self.assertEqual(chk.problems_in('<span aria-hidden={true} className="material-symbols-outlined">hotel</span>'), [])

    def test_icon_without_aria_hidden_fails_with_its_line(self):
        src = 'const a = 1;\n<div>\n  <span className="material-symbols-outlined">logout</span> Çıkış\n</div>\n'
        self.assertEqual(lines(src), [3])

    def test_aria_hidden_false_is_not_hidden(self):
        self.assertEqual(lines('<span aria-hidden="false" className="material-symbols-outlined">x</span>'), [1])
        self.assertEqual(lines('<span aria-hidden={false} className="material-symbols-outlined">x</span>'), [1])

    def test_rounded_and_sharp_variants_are_icons_too(self):
        self.assertEqual(lines('<span className="material-symbols-rounded">x</span>'), [1])
        self.assertEqual(lines('<span className="material-symbols-sharp">x</span>'), [1])


class Meaningful(unittest.TestCase):
    def test_role_img_with_a_label_passes(self):
        self.assertEqual(chk.problems_in('<span role="img" aria-label="Onaylandı" className="material-symbols-outlined">check_circle</span>'), [])
        self.assertEqual(chk.problems_in('<span role="img" aria-label={label} className="material-symbols-outlined">x</span>'), [])

    def test_role_img_without_a_label_fails(self):
        self.assertEqual(lines('<span role="img" className="material-symbols-outlined">check_circle</span>'), [1])
        self.assertEqual(lines('<span role="img" aria-label="" className="material-symbols-outlined">x</span>'), [1])

    def test_a_label_without_role_img_is_not_enough(self):
        self.assertEqual(lines('<span aria-label="Onaylandı" className="material-symbols-outlined">check_circle</span>'), [1])


class TagParsing(unittest.TestCase):
    def test_multi_line_tag_and_class_helper_calls(self):
        src = ('<span className={cn(\'material-symbols-outlined text-[20px]\', active && \'text-primary\')}\n'
               '  style={active ? { fontVariationSettings: "\'FILL\' 1" } : undefined}>\n  {item.icon}\n</span>')
        self.assertEqual(lines(src), [1])
        self.assertEqual(chk.problems_in(src.replace('<span ', '<span aria-hidden="true" ', 1)), [])

    def test_greater_than_inside_an_expression_does_not_end_the_tag(self):
        src = '<span className={`material-symbols-outlined ${n > 2 ? \'a\' : \'b\'}`} onClick={() => go(a => a > 1)}>x</span>'
        self.assertEqual(lines(src), [1])
        self.assertEqual(chk.problems_in(src.replace('<span ', '<span aria-hidden="true" ', 1)), [])

    def test_tag_directly_after_text_and_inside_an_expression(self):
        self.assertEqual(lines('Sonraki<span className="material-symbols-outlined">chevron_right</span>'), [1])
        self.assertEqual(lines('{ok ? <span className="material-symbols-outlined">done</span> : null}'), [1])

    def test_typescript_generics_and_comparisons_do_not_hide_a_later_icon(self):
        src = 'const [x, setX] = useState<string | null>(null);\nif (a<b) {}\nreturn <span className="material-symbols-outlined">x</span>;\n'
        self.assertEqual(lines(src), [3])

    def test_a_hidden_icon_next_to_a_bad_one_reports_only_the_bad_one(self):
        src = ('<span aria-hidden="true" className="material-symbols-outlined">a</span>\n'
               '<span className="material-symbols-outlined">b</span>\n')
        self.assertEqual(lines(src), [2])

    def test_other_elements_with_the_icon_class_fail_too(self):
        self.assertEqual(lines('<button aria-label="Kapat" className="material-symbols-outlined">close</button>'), [1])
        self.assertEqual(chk.problems_in('<button aria-label="Kapat"><span className="material-symbols-outlined" aria-hidden="true">close</span></button>'), [])


class Outside(unittest.TestCase):
    def test_class_name_outside_a_tag_fails_because_it_cannot_be_checked(self):
        self.assertEqual(len(chk.problems_in("const ICON = 'material-symbols-outlined';")), 1)

    def test_the_css_import_is_not_an_icon(self):
        self.assertEqual(chk.problems_in("import 'material-symbols/outlined.css';"), [])

    def test_sources_without_icons_give_nothing(self):
        self.assertEqual(chk.problems_in('export const a = <div className="x">y</div>;'), [])


class RealTree(unittest.TestCase):
    def test_no_icon_in_frontend_src_is_read_aloud(self):
        bad = []
        icons = 0
        for f in sorted(chk.SRC.rglob('*')):
            if f.suffix not in chk.EXTS or not f.is_file():
                continue
            src = f.read_text(errors='ignore')
            icons += len(chk.ICON.findall(src))
            bad += [f'{f.relative_to(chk.ROOT)}:{n}: {m}' for n, m in chk.problems_in(src)]
        self.assertGreater(icons, 100)
        self.assertEqual(bad, [])


if __name__ == '__main__':
    unittest.main()
