export const OFFICIAL_TIME_ZONE = 'America/Chicago';

const centralDate = new Intl.DateTimeFormat('en-US', {
  timeZone: OFFICIAL_TIME_ZONE, year: 'numeric', month: 'numeric', day: 'numeric',
});
const centralOffset = new Intl.DateTimeFormat('en-US', {
  timeZone: OFFICIAL_TIME_ZONE, timeZoneName: 'longOffset',
});

function localMidnight(year, month, day) {
  const midnight = Date.UTC(year, month - 1, day);
  // At 05:00 UTC Central is either midnight or 23:00 the previous day.
  // Both precede any US clock change on the deadline date.
  const offset = centralOffset.formatToParts(midnight + 5 * 3_600_000)
    .find(part => part.type === 'timeZoneName').value;
  const [, sign, hours, minutes] = /^GMT([+-])(\d{2}):(\d{2})$/.exec(offset);
  const offsetMillis = (Number(hours) * 60 + Number(minutes)) * 60_000;
  return new Date(midnight + (sign === '-' ? offsetMillis : -offsetMillis));
}

export function weeklySchedule(at) {
  const date = Object.fromEntries(centralDate.formatToParts(at).map(part => [part.type, Number(part.value)]));
  const civil = new Date(Date.UTC(date.year, date.month - 1, date.day));
  const sunday = date.day - civil.getUTCDay();
  const midnight = day => localMidnight(date.year, date.month, sunday + day);
  const submissionsClose = midnight(7);
  const paymentProcessingClose = midnight(11);
  return {
    enrollmentWeekStart: midnight(0),
    submissionsClose,
    reconciliationStart: submissionsClose,
    developerReviewClose: midnight(9),
    paymentProcessingClose,
    scheduledPayday: paymentProcessingClose,
  };
}

export function validateTimeZone(value) {
  if (typeof value !== 'string' || value.length > 100 || !/^(?:UTC|[A-Za-z][\w+-]*(?:\/[\w+-]+)+)$/.test(value)) {
    throw new RangeError('Choose a valid time zone');
  }
  return new Intl.DateTimeFormat('en-US', { timeZone: value }).resolvedOptions().timeZone;
}

export function reconciliationOpen(at) {
  const weekStart = weeklySchedule(at).enrollmentWeekStart;
  return at < weeklySchedule(new Date(weekStart.getTime() - 1)).paymentProcessingClose;
}
