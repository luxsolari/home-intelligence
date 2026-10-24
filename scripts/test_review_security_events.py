from datetime import datetime, timedelta, timezone
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('review', Path(__file__).with_name('review-security-events.py'))
review = importlib.util.module_from_spec(spec)
spec.loader.exec_module(review)


class ReviewTests(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 10, 24, tzinfo=timezone.utc)
        self.since = self.now - timedelta(days=7)
        self.event = {'event': 'sync_release_failed', 'at': self.now.isoformat(), 'runId': '10000000-0000-4000-8000-000000000001'}

    def parse(self, value):
        return review.normalize(json.dumps(value), self.since, self.now)

    def test_drops_every_unapproved_field(self):
        data = self.parse({**self.event, 'password': 'synthetic-private', 'request': {'token': 'synthetic-private'}})
        self.assertEqual(set(data), {'event', 'at', 'runId'})
        self.assertNotIn('synthetic-private', json.dumps(data))

    def test_wrapped_log_message_is_supported_without_exporting_wrapper(self):
        data = self.parse({'message': json.dumps(self.event), 'email': 'private@example.invalid'})
        self.assertEqual(data['event'], self.event['event'])
        self.assertNotIn('email', data)

    def test_invalid_json_is_ignored_without_echo(self):
        self.assertIsNone(review.normalize('synthetic-private', self.since, self.now))

    def test_unknown_event_is_ignored(self):
        self.assertIsNone(self.parse({**self.event, 'event': 'synthetic-secret'}))

    def test_old_future_and_naive_times_are_ignored(self):
        for value in [(self.since-timedelta(seconds=1)).isoformat(), (self.now+timedelta(hours=1)).isoformat(), '2026-10-24T00:00:00']:
            with self.subTest(value=value):
                self.assertIsNone(self.parse({**self.event, 'at': value}))

    def test_bad_run_id_does_not_escape(self):
        self.assertNotIn('runId', self.parse({**self.event, 'runId': 'synthetic-private'}))

    def test_recognizes_delivery_failure_without_raw_error(self):
        data = self.parse({'event': 'security_alert_delivery_failed', 'at': self.now.isoformat(), 'sourceEvent': 'sync_release_failed', 'error': 'synthetic-private'})
        self.assertEqual(data['sourceEvent'], 'sync_release_failed')
        self.assertNotIn('error', data)

    def test_archive_rejects_repository_and_children(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for destination in [root, root/'reports']:
                with self.assertRaises(ValueError):
                    review.archive({}, destination, repo=root)

    def test_private_archive_contains_only_filtered_record(self):
        with tempfile.TemporaryDirectory() as directory:
            output = review.archive({'records': [self.parse(self.event)]}, Path(directory)/'private', repo=Path(directory)/'repo')
            self.assertEqual(json.loads(output.read_text())['records'][0]['event'], 'sync_release_failed')


if __name__ == '__main__':
    unittest.main()
