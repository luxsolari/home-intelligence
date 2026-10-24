"""Filter supplied JSON/JSONL logs into a redacted manual incident review."""
import argparse
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import re
import sys
import uuid

EVENTS = frozenset({
    'sync_control_unavailable', 'sync_release_failed', 'sync_unexpected_failure',
    'security_alert_delivery_failed', 'security_alert_schedule_failed',
    'security_alert_configuration_invalid',
})
MAX_LINE_BYTES = 65536


def normalize(line, since, now):
    try:
        value = json.loads(line)
        for _ in range(3):
            if isinstance(value, dict) and value.get('event') in EVENTS:
                break
            if isinstance(value, dict):
                value = value.get('message')
            if isinstance(value, str):
                value = json.loads(value)
        if not isinstance(value, dict) or value.get('event') not in EVENTS:
            return None
        at = datetime.fromisoformat(str(value.get('at', '')).replace('Z', '+00:00'))
        if at.tzinfo is None or not since <= at <= now + timedelta(minutes=5):
            return None
        record = {'event': value['event'], 'at': at.astimezone(timezone.utc).isoformat().replace('+00:00', 'Z')}
        run_id = value.get('runId')
        if isinstance(run_id, str) and re.fullmatch(r'[0-9a-fA-F-]{36}', run_id):
            try:
                record['runId'] = str(uuid.UUID(run_id))
            except ValueError:
                pass
        if value.get('sourceEvent') in EVENTS:
            record['sourceEvent'] = value['sourceEvent']
        return record
    except (ValueError, TypeError, OverflowError):
        return None


def archive(report, directory, repo=None):
    root = (repo or Path(__file__).resolve().parents[1]).resolve()
    destination = Path(directory).resolve()
    if destination == root or root in destination.parents:
        raise ValueError('Incident archives must stay outside the repository')
    destination.mkdir(parents=True, exist_ok=True)
    name = 'security-review-' + datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S') + '-' + uuid.uuid4().hex[:8] + '.json'
    output = destination / name
    with output.open('x', encoding='utf-8') as handle:
        json.dump(report, handle, indent=2)
    return output


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--input', default='-', help='Supplied JSONL export, or - for stdin; no hosted query is made')
    parser.add_argument('--days', type=int, default=7, choices=range(1, 31))
    parser.add_argument('--archive-dir', help='Optional private directory outside this checkout; files are never deleted')
    args = parser.parse_args()
    now = datetime.now(timezone.utc)
    since = now - timedelta(days=args.days)
    source = sys.stdin.buffer if args.input == '-' else open(args.input, 'rb')
    records, scanned, skipped = [], 0, 0
    truncated = False
    try:
        while scanned < 10000:
            line = source.readline(MAX_LINE_BYTES + 1)
            if not line:
                break
            scanned += 1
            if len(line) > MAX_LINE_BYTES:
                truncated = True
                break
            record = normalize(line.decode('utf-8', errors='replace'), since, now)
            if record:
                records.append(record)
            else:
                skipped += 1
        if scanned == 10000:
            truncated = True
    finally:
        if args.input != '-':
            source.close()
    report = {
        'reviewed_at': now.isoformat(), 'review_window_days': args.days,
        'coverage': 'Supplied logs only; expired or unexported hosting logs may be missing',
        'retention': 'Review window only; saved reports are retained until operator disposition',
        'scanned_lines': scanned, 'skipped_lines': skipped, 'input_limit_reached': truncated,
        'counts': {event: sum(r['event'] == event for r in records) for event in sorted(EVENTS)},
        'records': records,
    }
    if args.archive_dir:
        try:
            archive(report, args.archive_dir)
        except ValueError as error:
            parser.error(str(error))
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    main()
