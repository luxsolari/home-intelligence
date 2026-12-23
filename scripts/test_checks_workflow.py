"""Guard the isolated database regression coverage in the Checks workflow.

This intentionally parses only the workflow's current simple job/step layout,
without requiring a YAML package on the CI runner.
"""
import ast
from pathlib import Path
import re
import unittest


ROOT = Path(__file__).resolve().parents[1]
WORKFLOW = ROOT / '.github/workflows/checks.yml'
BALANCE = (
    'test_balance_ledger.py',
    'test_balance_reference_dates.py',
    'test_balance_page_mixed_null_rpc_focused.py',
    'test_transaction_pagination.py',
    'test_undated_cursor_focused.py',
    'test_dashboard_investment_partial_focused.py',
    'test_dashboard_reference_opening_focused.py',
)
INVESTMENT = (
    'test_investment_reconciliation.py',
    'test_investment_undated_concurrency.py',
    'test_investment_read_snapshot.py',
    'test_investment_future_events.py',
    'test_investment_future_legacy_read.py',
    'test_investment_mixed_live_review_focused.py',
    'test_investment_legacy_review_durable.py',
    'test_investment_snapshot_stale_focused.py',
    'test_household_timezone_consistency.py',
    'test_transaction_delete_rls_focused.py',
    'test_release_cutover_focused.py',
    'test_investment_valuation_history_focused.py',
    'test_investment_valuation_history_postgrest_focused.py',
    'test_investment_history_page_focused.py',
)


def image(script):
    tree = ast.parse((ROOT / 'scripts' / script).read_text(encoding='utf-8'))
    for node in tree.body:
        if isinstance(node, ast.Assign) and any(isinstance(t, ast.Name) and t.id == 'IMAGE' for t in node.targets):
            return ast.literal_eval(node.value)
    raise AssertionError(f'{script} has no literal IMAGE')


def job_text(name):
    text = WORKFLOW.read_text(encoding='utf-8')
    match = re.search(rf'^  {re.escape(name)}:\s*\n(.*?)(?=^  [\w-]+:\s*\n|\Z)', text, re.M | re.S)
    if not match:
        raise AssertionError(f'workflow job {name} missing')
    return match.group(1)


def active_lines(text):
    lines = [line.strip() for line in text.splitlines() if line.strip() and not line.lstrip().startswith('#')]
    return [line.removeprefix('run: ') if line.startswith('run: python3 scripts/') else line for line in lines]


class ChecksWorkflowTests(unittest.TestCase):
    def test_isolated_regression_scripts_run_in_required_jobs(self):
        for job, scripts in [('balance-regressions', BALANCE), ('investment-reconciliation', INVESTMENT)]:
            lines = active_lines(job_text(job))
            for script in scripts:
                with self.subTest(job=job, script=script):
                    self.assertTrue((ROOT / 'scripts' / script).is_file(), script)
                    self.assertIn(f'python3 scripts/{script}', lines)
            self.assertFalse(any(re.match(r'(?:-\s*)?(?:if|continue-on-error):', line) for line in lines), job)

    def test_each_database_job_pulls_both_pinned_fixture_images_before_tests(self):
        db = image('test_investment_reconciliation.py')
        rest = image('test_transaction_pagination.py')
        self.assertEqual(rest, image('test_investment_valuation_history_postgrest_focused.py'))
        for value in (db, rest):
            self.assertRegex(value, r'@sha256:[0-9a-f]{64}$')
        for job, scripts in [('balance-regressions', BALANCE), ('investment-reconciliation', INVESTMENT)]:
            lines = active_lines(job_text(job))
            pull = next((i for i, line in enumerate(lines) if "'docker', 'pull'" in line), None)
            self.assertIsNotNone(pull, job)
            assert pull is not None
            for source in ('test_investment_reconciliation.py', 'test_transaction_pagination.py'):
                self.assertIn(f"scripts/{source}", lines[pull])
            self.assertLess(pull, min(lines.index(f'python3 scripts/{script}') for script in scripts))

    def test_workflow_guard_is_itself_run_by_verify(self):
        self.assertIn('- run: python3 scripts/test_checks_workflow.py', active_lines(job_text('verify')))

    def test_cursor_application_dependencies_are_installed_first(self):
        lines = active_lines(job_text('balance-regressions'))
        install = lines.index('- run: pnpm install --frozen-lockfile --ignore-scripts')
        self.assertLess(install, lines.index('python3 scripts/test_undated_cursor_focused.py'))


if __name__ == '__main__':
    unittest.main()
