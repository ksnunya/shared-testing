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

Testers rated below 4.0 can join up to 3 new campaigns per official week. Testers rated 4.0 or higher qualify for additional joins. There is no limit on simultaneous active campaigns. The official week runs Sunday through Saturday in America/Chicago time. Tester submissions close at midnight ending Saturday, and developer reviews close at midnight ending Monday. Corrections, disputes, and administrative reconciliation occur Sunday through Wednesday. Payment processing closes at midnight ending Wednesday. Thursday is the scheduled payday. Undisputed payments proceed independently. Dates and deadlines display in the selected time zone. Withdrawals and removals retain their join event. Retrying an existing active enrollment does not create a join. Campaign capacity and submission deadlines still apply.

`render.yaml` defines a separate free web service and a free, internally accessible PostgreSQL database. Supply synthetic passwords through Render environment variables. The server checks `/health` against PostgreSQL after migrations run. The existing static preview is external to this Blueprint. Free PostgreSQL instances have a limited lifetime.

Public account creation, funding authorization, and actual financial transactions are disabled. Evidence uploads and the full approved role workflows are still in development.

Private survey media and application icon uploads require a private S3-compatible bucket configured through `EVIDENCE_BUCKET`, `EVIDENCE_REGION`, optional `EVIDENCE_ENDPOINT`, and write/read credentials supplied through the AWS SDK environment credential chain. Review access yields a 60-second signed download. Staging uses a `synthetic/` prefix. No bucket is provisioned by the Render Blueprint.
