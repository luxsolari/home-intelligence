"""Guard PR coverage for both disposable partial-diagnostics database suites."""
from pathlib import Path
import re
import unittest

ROOT = Path(__file__).resolve().parents[1]

class PartialDiagnosticsCI(unittest.TestCase):
    def test_database_suites_run_unconditionally_in_balance_job(self):
        workflow = (ROOT / '.github/workflows/checks.yml').read_text(encoding='utf-8')
        job = re.search(r'^  balance-regressions:\s*\n(.*?)(?=^  [\w-]+:\s*\n|\Z)', workflow, re.M | re.S)
        self.assertIsNotNone(job, 'balance-regressions job missing')
        assert job is not None
        lines = [line.strip() for line in job.group(1).splitlines() if line.strip() and not line.lstrip().startswith('#')]
        self.assertFalse(any(re.match(r'(?:-\s*)?(?:if|continue-on-error):', line) for line in lines))
        pull = next(i for i, line in enumerate(lines) if "'docker', 'pull'" in line and 'test_investment_reconciliation.py' in line)
        for command in ('python3 scripts/test_partial_balance_diagnostics_unique.py',
                        'python3 -m scripts.test_partial_period_diagnostics_unique'):
            with self.subTest(command=command):
                self.assertIn(command, lines)
                self.assertGreater(lines.index(command), pull)

    def test_guard_runs_in_verify(self):
        workflow = (ROOT / '.github/workflows/checks.yml').read_text(encoding='utf-8')
        job = re.search(r'^  verify:\s*\n(.*?)(?=^  [\w-]+:\s*\n|\Z)', workflow, re.M | re.S)
        self.assertIsNotNone(job)
        assert job is not None
        self.assertIn('- run: python3 scripts/test_partial_diagnostics_ci_unique.py', [line.strip() for line in job.group(1).splitlines()])

if __name__ == '__main__':
    unittest.main()
