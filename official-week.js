const SharedTestingTime = (() => {
const OFFICIAL_TIME_ZONE = 'America/Chicago';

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

function weeklySchedule(at) {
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

function validateTimeZone(value) {
  if (typeof value !== 'string' || value.length > 100 || !/^(?:UTC|[A-Za-z][\w+-]*(?:\/[\w+-]+)+)$/.test(value)) {
    throw new RangeError('Choose a valid time zone');
  }
  return new Intl.DateTimeFormat('en-US', { timeZone: value }).resolvedOptions().timeZone;
}
function getZone(role) {
  try { return validateTimeZone(localStorage.getItem('st-time-zone-' + role)); }
  catch { return OFFICIAL_TIME_ZONE; }
}
function format(value, role) {
  if (!value) return 'Awaiting confirmation';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: getZone(role), dateStyle: 'medium', timeStyle: 'short',
  }).format(new Date(value));
}
function field(role) {
  return '<form data-time-zone="' + role + '"><label>Display time zone <input name="timeZone" required value="' +
    getZone(role) + '"></label><button type="submit">Save time zone</button><p role="status"></p></form>';
}
function save(event) {
  const form = event.target;
  if (!form.dataset.timeZone) return false;
  event.preventDefault();
  try {
    const zone = validateTimeZone(form.elements.timeZone.value.trim());
    localStorage.setItem('st-time-zone-' + form.dataset.timeZone, zone);
    form.querySelector('[role="status"]').textContent = 'Display time zone saved. Official cutoffs use Central Time.';
  } catch {
    form.querySelector('[role="status"]').textContent = 'Enter an IANA time zone, such as America/Chicago or Europe/London.';
  }
  return true;
}
function schedule(role) {
  const week = weeklySchedule(new Date());
  const countdown = Math.max(0, Math.ceil((week.submissionsClose - Date.now()) / 3_600_000));
  return '<p>Submission cutoff: ' + format(week.submissionsClose, role) + ' · ' + countdown +
    ' hours remaining. Reviews close: ' + format(week.developerReviewClose, role) +
    '. Processing closes: ' + format(week.paymentProcessingClose, role) +
    '. Thursday payday: ' + format(week.scheduledPayday, role) + ' (' + getZone(role) + ').</p>';
}
return { weeklySchedule, getZone, format, field, save, schedule };
})();
