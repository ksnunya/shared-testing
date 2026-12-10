<img src="branding/icon.webp" alt="Shared Testing app icon" width="100" />

# Shared Testing

**Community software testing marketplace | Portfolio project | Active development**

Shared Testing connects software developers with independent testers who evaluate applications, document defects, complete structured surveys and provide actionable feedback. The project explores quality assurance, role-based workflows, evidence management, payment reconciliation and responsible handling of user data.

## Explore the project

| Experience | Link |
| --- | --- |
| Public website | [Live demo](https://shared-testing-preview.onrender.com/) |
| Tester workspace | [Tester dashboard](https://shared-testing-preview.onrender.com/tester-demo.html) |
| Developer workspace | [Developer dashboard](https://shared-testing-preview.onrender.com/developer-demo.html) |
| Administrator workspace | [Administrator dashboard](https://shared-testing-preview.onrender.com/admin-demo.html) |
| Developer information | [Participation information](https://shared-testing-preview.onrender.com/developers.html) |
| Integrated staging | [Staging environment](https://shared-testing-integrated-staging-xa80.onrender.com/staging.html) |
| Backend development | [integrated-staging branch](https://github.com/ksnunya/shared-testing/tree/integrated-staging) |

The public preview is intended for demonstration and evaluation using fictional data. Staging is a separate development environment; authentication may be required. No public registration, real charges or live payouts are authorized by this README.

## Intended users

- **Testers:** Discover suitable campaigns, review requirements, complete assignments, document defects, submit surveys and track compensation.
- **Developers:** Manage applications and campaigns, define testing requirements, review submissions and monitor compensation obligations.
- **Administrators:** Independently assess applications, manage disputes, monitor tester workloads and reconcile campaign activity.

## Product design

The approved interface includes separate tester, developer and administrator experiences, public information pages, orientation and documentation, profile settings, and a shared blue, lavender and teal visual theme.

The intended operating model includes prepaid campaigns, a minimum 14-day campaign duration, a 48-hour first-survey lock following enrollment, evidence-based reviews, and weekly compensation processing. These are product requirements; their presence here does not certify complete backend implementation.

### Current policy targets

The official operating week is Sunday through Saturday in America/Chicago. The standard allowance is three new campaign enrollments per week; testers rated 4.0 or above may qualify for up to ten. There is no universal simultaneous active campaign cap. Administrators may assign individual workload limits, with explicit tester acceptance required for increases and notification and appeal rights for decreases.

| Event | Official Central Time deadline |
| --- | --- |
| Enrollment reset | Sunday, 12:00 AM |
| Tester submission cutoff | End of Saturday |
| Latest approved task extension | Monday, 12:00 PM |
| Developer review cutoff | End of Monday |
| Corrections and dispute reconciliation | Sunday through Wednesday |
| Payment processing cutoff | End of Wednesday |
| Scheduled payday | Thursday, subject to settlement |

Local time zone display, workload assistance, administrative capacity controls and the weekly payment schedule are implementation and acceptance targets. Rewards and leaderboards are not part of the current product scope.

## Technical architecture

| Layer | Technology / approach |
| --- | --- |
| Public preview | HTML, CSS and JavaScript with fictional demonstration data |
| Integrated application | Node.js server and JavaScript modules |
| Persistence | PostgreSQL, versioned SQL migrations and the Node PostgreSQL driver |
| Authentication | Synthetic staging accounts, password hashing, sessions, CSRF protection and role checks in development |
| Hosting | Separate Render preview and integrated staging environments |
| Payments | Stripe sandbox integration and reconciliation development |
| Quality assurance | Node test runner, syntax checks, contrast checks and Playwright screenshot capture |

The default branch contains the public demo. The integrated-staging branch contains ongoing backend and integration work. See the [requirements documentation](docs/) for additional project specifications; historical requirements may be superseded by newer approved decisions.

## Verification status

Baseline: December 9, 2026. Integrated staging deployment reported from [66ad7f4](https://github.com/ksnunya/shared-testing/commit/66ad7f48a618279668b2b15a02068381815ca16f).

| Area | Reported verification |
| --- | --- |
| Automated tests | 26 of 26 passed locally and on Render |
| PostgreSQL migrations | 15 of 15 verified on Render |
| Survey workflow | Rollback-only integration checks passed for submission, spam rejection, draft retention, locking, duplicates and role-scoped access |
| Survey evidence | Authorization checks passed; actual private object-storage transfer outstanding |
| Application health | Error grouping and critical-error reporting implemented in staging; grouping integration checks passed |
| Payment exceptions | Detection integration checks passed; signed synthetic Stripe events passed signature, failure, amount-mismatch and replay checks |
| Browser acceptance | Authenticated desktop and mobile walkthroughs outstanding |
| Real provider testing | Stripe sandbox checkout and payout flows outstanding; tester payout settlement disabled |

Staging implements five editable starter questions, up to two developer additions and four locked questions for eligible Google Play campaigns. Tester history, developer review and administrator views share one PostgreSQL submission; corrections are appended. Automated screening flags questionable answers without automatically changing tester ratings. The first-survey lock, evidence requirements and final developer rating remain in scope.

The staging administrator health center groups sanitized browser, API, submission and server errors. Payment reconciliation tracks overdue reviews, missed deadlines, disputes and sandbox exceptions. Eligible sandbox Checkout retries are audited and duplicate-protected; Checkout confirmation alone cannot establish tester payout settlement.

The visual-theme commits remain [preview](https://github.com/ksnunya/shared-testing/commit/f58521ccc6fd4f0ed9f7a8212e953523e6c06204) and [staging](https://github.com/ksnunya/shared-testing/commit/b2d882a60f532106793fed968460d97c1b91da3e). Earlier contrast checks met 4.5:1 for tested combinations. The screenshot capture script was repaired, but its latest sandbox run produced zero new screenshots because Chromium launch and destination-folder access were blocked. Existing captures were preserved.

These results are from the development report, not a live CI badge or independent certification. The referenced GitHub commit was confirmed to exist. Public preview interactions are not proof of persistent survey storage. Production registration, actual financial transactions and tester payout settlement remain disabled.

### Portfolio release checklist

- [ ] Pay for Scrimba subscription
- [ ] Complete and review orientation videos
- [ ] Create advertising video with QR code
- [ ] Download and integrate videos (owner marked complete in chat checklist; integration artifacts not independently verified)
- [ ] Add our applications through the admin workspace
- [ ] Create our sample evaluation campaigns
- [ ] Verify public feedback surveys and community interest collection
- [ ] Perform final browser walkthroughs
- [x] Update GitHub README with latest results
- [ ] Publish portfolio links

Paid video work and formal portfolio publication are on hold pending funding. The owner has deferred adding portfolio applications until the other preparation is substantially underway or complete. No portfolio applications or campaigns were added in the reported staging update. Public feedback collection must be verified before advertising it as persistent.

## Portfolio testing guide

1. Open the public preview and explore the tester, developer and administrator dashboards.
2. Review campaign requirements, navigation, orientation, profile settings, review states and payment timelines.
3. Check readability at desktop and mobile sizes, including menus, dialogs and form controls.
4. Record the page URL, device/browser, reproduction steps, expected behavior, actual behavior and a sanitized screenshot when reporting a defect.
5. Label observations as demo behavior, verified integration behavior, or untested functionality. Do not enter real personal data, credentials, patient records or payment information.

Report reproducible issues through the [GitHub issue tracker](https://github.com/ksnunya/shared-testing/issues), where available. Do not post secrets or sensitive information.

### Local development

For the static preview, serve the repository's HTML pages using a local HTTP server. For integrated development, inspect the integrated-staging branch's package.json, environment example and migration documentation before installing dependencies or configuring an isolated PostgreSQL database. Never commit environment secrets.

The reported staging unit-test command is:

```sh
node --test --test-isolation=none
```

Run it from the integrated application directory after preparing its dependencies. Use synthetic fixtures only. Do not connect test scripts to a production payment account.

## Security and release boundaries

The application is under active development. Production release requires verified database migrations and persistence, tenant isolation, authenticated role workflows, secure private evidence handling, independent assessments, payment reconciliation, and end-to-end acceptance testing. The preview does not authorize public registration or financial transactions.

This project uses fictional demonstration records. No real patient records or protected health information should be submitted.

## Portfolio focus

Product requirements and workflow design, software quality assurance, database design, secure role-based access, accessibility, defect reporting, payment lifecycle design and iterative development with documented acceptance criteria.

Orientation videos and additional testing artifacts will be added after review. The project is suitable for portfolio review and demonstration testing; it is not represented as a production-ready financial marketplace.
