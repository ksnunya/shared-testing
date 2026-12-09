# shared-testing
Community software testing marketplace.

The static pages are the design preview. The integrated synthetic staging workspace is at `/staging.html`.

## Local development

Use Node.js 24 and a separate PostgreSQL database. Copy `.env.example` to `.env`, set the database connection and three distinct synthetic account passwords of at least 12 characters, and run:

```sh
npm install
node --env-file=.env db/migrate.mjs
node --env-file=.env db/seed.mjs
node --env-file=.env server.mjs
```

Open `http://localhost:3000/staging.html` and use `tester@example.test`, `developer@example.test`, or `admin@example.test` with the corresponding configured password. Seeding creates missing accounts and leaves existing passwords untouched. Run `npm test` for unit tests and `node --env-file=.env db/check.mjs` for a PostgreSQL integration check using rolled-back fixtures. These are independent of the sequential acceptance checks in `AGENTS.md`.

## Render staging

Testers rated below 4.0 can join up to 3 new campaigns per official week. Testers rated 4.0 or higher may qualify for up to 10 new joins per official week under the approved policy. There is no universal simultaneous active campaign cap; individual workload limits may be assigned by administrators. Increases require tester acceptance; decreases require notification and allow appeal. Implementation of these individual controls still requires acceptance verification. The official week runs Sunday through Saturday in America/Chicago time. Tester submissions close at midnight ending Saturday, and developer reviews close at midnight ending Monday. Corrections, disputes, and administrative reconciliation occur Sunday through Wednesday. Payment processing closes at midnight ending Wednesday. Thursday is the scheduled payday. Undisputed payments proceed independently. Dates and deadlines display in the selected time zone. Withdrawals and removals retain their join event. Retrying an existing active enrollment does not create a join. Campaign capacity and submission deadlines still apply.

`render.yaml` defines a separate free web service and a free, internally accessible PostgreSQL database. Supply synthetic passwords through Render environment variables. The server checks `/health` against PostgreSQL after migrations run. The existing static preview is external to this Blueprint. Free PostgreSQL instances have a limited lifetime.

Public account creation, funding authorization, and actual financial transactions are disabled. Private evidence transfers and authenticated browser workflows still require acceptance verification.

Private survey media and application icon uploads require a private S3-compatible bucket configured through `EVIDENCE_BUCKET`, `EVIDENCE_REGION`, optional `EVIDENCE_ENDPOINT`, and write/read credentials supplied through the AWS SDK environment credential chain. Review access yields a 60-second signed download. Staging uses a `synthetic/` prefix. No bucket is provisioned by the Render Blueprint.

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

