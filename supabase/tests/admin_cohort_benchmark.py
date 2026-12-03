"""Read-only EXPLAIN ANALYZE of the installed RPCs using an existing admin.
Run: python3 supabase/tests/admin_cohort_benchmark.py
No role changes; request claims are transaction-local and affect this query only.
"""
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
results = []
for days in (30, 90):
    for kind in ('funnel', 'entry'):
        name = 'rpc_admin_cohort_' + kind
        sql = "SELECT set_config('request.jwt.claim.sub',(SELECT user_id::text FROM public.user_roles WHERE role='admin' LIMIT 1),true); "
        sql += f'EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT * FROM public.{name}({days});'
        run = subprocess.run(['lovable', 'supabase', 'query', sql, '--json'], cwd=ROOT,
                             capture_output=True, text=True, timeout=60)
        if run.returncode:
            raise RuntimeError(run.stderr)
        plan = json.loads(run.stdout)['rows'][0]['QUERY PLAN'][0]
        row = dict(function=name, days=days, execution_ms=plan['Execution Time'],
                   rows=plan['Plan']['Actual Rows'], shared_read_blocks=plan['Plan']['Shared Read Blocks'],
                   shared_hit_blocks=plan['Plan']['Shared Hit Blocks'],
                   temp_written_blocks=plan['Plan']['Temp Written Blocks'])
        assert row['rows'] == (15 if kind == 'funnel' else 1), row
        assert row['execution_ms'] < (3000 if days == 30 else 8000), row
        results.append(row)
print(json.dumps(results, indent=2))
