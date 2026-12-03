"""Read-only live-data equivalence checks. Run: python3 supabase/tests/admin_cohort_regression.py.

Both query versions execute in one statement/snapshot, with the same now().
The CLI read role cannot execute is_admin; these tests exercise the admin data
branch explicitly. Access guards and actual RPC latency are verified separately.
No fixtures are inserted; only aggregate differences are returned.
"""
import json
import re
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MIGRATION = ROOT / 'supabase/migrations/20261203163000_optimize_admin_cohort.sql'
COLUMNS = {
    'entry': 'total,via_landing,direto',
    'funnel': 'ordem,etapa,definicao,pessoas,nao_precisava,medicao_desde',
}


def body(sql, kind, params):
    definition = sql.split('CREATE OR REPLACE FUNCTION public.rpc_admin_cohort_' + kind)[1]
    query = definition.split('AS $function$')[1].split('$function$')[0].strip().rstrip(';')
    query = query.replace('public.is_admin(auth.uid())', 'true')
    for name, value in params.items():
        literal = 'NULL' if value is None else ("'" + value.replace("'", "''") + "'" if isinstance(value, str) else str(value))
        if name in ('p_origem', 'p_device', 'p_browser'):
            literal += '::text'
        query = re.sub(r'\b' + name + r'\b', literal, query)
    return query


def compare(kind, days=30, offset=0, origin=None, device=None, browser=None):
    params = dict(p_days=days, p_offset_days=offset, p_origem=origin, p_device=device, p_browser=browser)
    original = (ROOT / f'supabase/tests/fixtures/admin_cohort_{kind}_original.sql').read_text()
    old = body(original, kind, params)
    new = body(MIGRATION.read_text(), kind, params)
    query = f'''WITH original({COLUMNS[kind]}) AS MATERIALIZED ({old}),
      optimized({COLUMNS[kind]}) AS MATERIALIZED ({new}),
      diff AS ((SELECT * FROM original EXCEPT ALL SELECT * FROM optimized)
        UNION ALL (SELECT * FROM optimized EXCEPT ALL SELECT * FROM original))
      SELECT (SELECT count(*) FROM diff) AS differences,
        (SELECT count(*) FROM original) AS original_rows,
        (SELECT count(*) FROM optimized) AS optimized_rows;'''
    result = subprocess.run(['lovable', 'supabase', 'query', query, '--json'],
                            cwd=ROOT, capture_output=True, text=True, timeout=60)
    if result.returncode:
        raise RuntimeError(result.stderr)
    return json.loads(result.stdout)['rows'][0]


class CohortEquivalence(unittest.TestCase):
    def assert_equivalent(self, kind, **params):
        result = compare(kind, **params)
        self.assertEqual(result['differences'], 0, params)
        self.assertEqual(result['optimized_rows'], 15 if kind == 'funnel' else 1)

    def test_funnel_30_days_all_columns_and_counts(self):
        self.assert_equivalent('funnel', days=30)

    def test_funnel_90_days_all_columns_and_counts(self):
        self.assert_equivalent('funnel', days=90)

    def test_funnel_previous_period(self):
        self.assert_equivalent('funnel', days=30, offset=30)

    def test_funnel_device_filter_including_null_events(self):
        self.assert_equivalent('funnel', days=30, device='mobile')

    def test_funnel_browser_default_normal(self):
        self.assert_equivalent('funnel', days=30, browser='normal')

    def test_funnel_origin_case_insensitive_and_combined_filters(self):
        self.assert_equivalent('funnel', days=90, origin='TikTok', device='desktop', browser='interno')

    def test_funnel_no_matching_origin(self):
        self.assert_equivalent('funnel', days=30, origin='__cohort_no_such_origin__')

    def test_funnel_minimum_period_and_negative_offset(self):
        self.assert_equivalent('funnel', days=0, offset=-1)

    def test_entry_30_days_historical_landing_match(self):
        self.assert_equivalent('entry', days=30)

    def test_entry_90_days_historical_landing_match(self):
        self.assert_equivalent('entry', days=90)

    def test_entry_previous_period(self):
        self.assert_equivalent('entry', days=30, offset=30)

    def test_entry_minimum_period_null_offset(self):
        self.assert_equivalent('entry', days=0, offset=None)


if __name__ == '__main__':
    unittest.main(verbosity=2)
