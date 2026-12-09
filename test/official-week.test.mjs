import assert from 'node:assert/strict';
import test from 'node:test';
import { reconciliationOpen, validateTimeZone, weeklySchedule } from '../lib/official-week.mjs';

test('Sunday midnight Central starts a new week and assigns Monday and Wednesday cutoffs', () => {
  const saturday = weeklySchedule(new Date('2026-12-06T05:59:59.999Z'));
  const sunday = weeklySchedule(new Date('2026-12-06T06:00:00Z'));
  assert.equal(saturday.submissionsClose.toISOString(), '2026-12-06T06:00:00.000Z');
  assert.deepEqual(sunday.enrollmentWeekStart, saturday.submissionsClose);
  assert.equal(saturday.developerReviewClose.toISOString(), '2026-12-08T06:00:00.000Z');
  assert.equal(saturday.paymentProcessingClose.toISOString(), '2026-12-10T06:00:00.000Z');
  assert.deepEqual(saturday.scheduledPayday, saturday.paymentProcessingClose);
});

test('Central calendar weeks span 167 and 169 elapsed hours on clock-change weeks', () => {
  for (const [instant, hours] of [['2026-03-08T18:00:00Z', 167], ['2026-11-01T18:00:00Z', 169]]) {
    const week = weeklySchedule(new Date(instant));
    assert.equal((week.submissionsClose - week.enrollmentWeekStart) / 3_600_000, hours);
  }
});

test('time zone preferences accept IANA zones and reject numeric offsets and invalid names', () => {
  assert.equal(validateTimeZone('America/Los_Angeles'), 'America/Los_Angeles');
  assert.throws(() => validateTimeZone('+01:00'), RangeError);
  assert.throws(() => validateTimeZone('Invalid/Zone'), RangeError);
});

test('reconciliation closes at midnight ending Wednesday and reopens Sunday', () => {
  assert.equal(reconciliationOpen(new Date('2026-03-12T04:59:59.999Z')), true);
  assert.equal(reconciliationOpen(new Date('2026-03-12T05:00:00.000Z')), false);
  assert.equal(reconciliationOpen(new Date('2026-03-15T05:00:00.000Z')), true);
});
