# Shared Testing implementation and acceptance contract

Build the existing project, not a replacement project. Preserve public landing pages and reviewed role-specific designs. Read all documents in docs/ before changing application code; later explicit requirements override earlier proposals. Use fictional data only until production readiness is separately approved. No live registration, messages, payments or tax identifiers in the demo.

Implement in one integrated development branch, with automated tests and migrations. Use a conventional Node LTS server with PostgreSQL for persistent data, server-side authorization, secure session cookies, CSRF protection, input validation, parameterized queries, password hashing and rate limits. Use environment variables for secrets; never commit secrets. Use private object storage for evidence, signed access, MIME/size validation and authorization. Document configuration and provide a local development mode. Existing static Render preview stays available; deploy the integrated application as a separate staging web service when tests pass. Do not provision paid resources without explicit approval.

Acceptance test order:
1. Account registration/login in isolated test mode; role permissions, verified email simulation, unique sequential numerical tester IDs from 1010; private data boundaries.
2. Developer app creation, icon limits, campaign builder, survey builder and publish/funding state.
3. Tester campaign discovery, filters, bookmarks, maximum three active enrollments, atomic slot allocation, 48 elapsed hour grace period, withdrawal and removal reasons.
4. Testing workspace, back navigation, split sizing, save/resume, survey evidence, submission locks, crash reporting and qualifying crash compensation.
5. Developer submission review, checklist ratings, normalized weighting, required reasons/evidence for low ratings, final survey developer rating and aggregate recalculation.
6. Payment timeline, 72 hour review plus 72 hour initiation, approval, overdue escalation, distinct settlement confirmation, test-mode ledger and Stripe sandbox boundaries; no actual transfer.
7. Idempotent reward ledger, personal totals only on private tester dashboard, menu-only weekly/monthly/all-time leaderboard with numerical IDs, opt-in and period earnings, no real raffle.
8. Scoped campaign messages, compact message icons, notifications, support and dispute workflows, audit trail and administrator authority.
9. Public tester/developer profiles, optional tester visibility, no private personal data, verified metrics, shareable URLs; documentation center with role visibility and version history.
10. Independent application assessment, separate from developer self-assessment; no funding authorization without independent evidence.
11. Tax reporting ledger and year-specific threshold configuration, simulated W9 status only, no real tax identifiers or filing. Future staffing feature remains documented, not a live job system.
12. Accessibility, mobile, concurrency, error handling, security tests, restart persistence, deployment smoke tests and complete end-to-end scenarios.

Do not mark an acceptance test passed without execution evidence. Report remaining blockers, exact commands and test results. Implement all approved requirements, including those not repeated in this outline. Never silently replace approved business rules with defaults. Keep the public demo clearly labeled; production go-live requires separate approval.

Implement the temporary referral promotion in docs/referral-promotion.md, disabled by default, with separate budget, qualification, idempotency, ledger and acceptance tests. Do not enable actual bonuses until approved.

Referral promotion update: the referring tester has only their initial 30 days following account activation to refer a new tester and have that tester join a campaign. Maximum two qualifying referrals per membership, not two every month. $5 per qualifying referral plus eligible earnings match during the referred tester's own first 30 days. See docs/referral-promotion.md for qualification, cutoff and settlement rules. No live promotion until funded and enabled.

Latest referral clarification supersedes first-campaign-only wording: each referred member has a separate 30-day earnings window from their own activation. No new match accrues after that cutoff; already earned unpaid or in-review amounts remain eligible for later verified settlement. Referrer must refer and referred member must enroll within referrer's initial 30 days; maximum two referrals. See referral-promotion.md.


## Direct referrals only
Referral rewards are single-level only. A tester may earn a $5 bonus and eligible earnings match only for their own direct qualifying referrals, subject to the existing two-referral limit and 30-day windows. If a referred tester refers another person, only that direct referrer can qualify for rewards from the new referral. No upstream, indirect, multi-level or downstream referral rewards, commissions or earnings matches. Match eligible campaign compensation only; never match referral bonuses or matched earnings received by the referred tester. Example: Tester 1010 refers 1024, and 1024 refers 1036. Tester 1010 may receive rewards based on 1024's eligible campaign work only; 1010 receives nothing from 1036's work or 1024's referral rewards.


## External opportunities
Implement the separate Other Opportunities tester menu and administrator-managed listings described in docs/external-opportunities.md. No active external referral URLs until supplied and verified.


## AI Agent Evaluation
Support the campaign category and evaluation workflows in docs/ai-agent-evaluation.md. Category is distinct from distribution platform; reuse existing campaign policies. Add to acceptance testing.

Implement mandatory one-time full introductory video completion plus short orientation survey submission before first campaign enrollment, including invitations. Enforce server-side and test attempts to bypass either requirement. Keep browsing and bookmarks available. Do not mark the intro video or survey content final until supplied. See tester-dashboard-requirements.md. Add diverse pre-deployment AI agent evaluation outreach positioning from docs/ai-agent-evaluation.md.

Implement startup milestone tracking and server-side referral activation gating per docs/startup-outreach-and-launch.md: 100 registered applications AND 20 active developers, plus operator approval. Keep the referral promotion disabled initially. Add boundary tests for both thresholds and prevent activation based on demo data. Clipping acquisition is external and not a new live payment integration. Enforce launch quality gates and regression testing before production.


## Active beta and feedback
Apply docs/beta-testing-and-feedback.md: owner-first active beta, defect iteration, screenshot/recording assets, dedicated tester Compensation and optional App feedback pages, private admin feedback review and fair aggregate publication only after approval. Keep separate referral savings reserve and existing milestone gate. Test optional fields, persistence, permissions and aggregate integrity. Production remains separate.

## Developer beta participation incentive
Offer qualifying developer beta testers up to $100 toward one free campaign in exchange for helping test Shared Testing. This is operator-funded promotional campaign credit, not cash, not a withdrawable wallet and not a recurring entitlement. Proposed controls: one award and one redemption per verified developer account, require genuine beta participation and administrator approval regardless of positive or negative feedback, reserve startup funds before issuance, apply credit at campaign checkout, record credit usage and prevent duplicate redemption atomically. Unused credit does not carry to a second campaign; if campaign total exceeds $100, disclose the balance payable before confirmation. Tester compensation and payment obligations remain unchanged. Exact qualifying activities, expiration and whether the credit covers the platform fee as well as tester budget remain to be finalized; proposed default is up to $100 of total checkout cost inclusive of fee, with no charge for a qualifying campaign costing $100 or less. No live credit issuance or actual funding during initial synthetic beta; activate only with approved budget and terms. Track promotional costs separately from developer funding, tester compensation and referral reserves.

## Initial developer beta cohort
Recruit 15 developers to help test Shared Testing itself. Each qualifying participant may receive up to $100 toward one campaign, creating a maximum $1,500 initial promotional credit commitment. This is the initial cohort target and award limit, not the existing 20-active-developer referral milestone. Their campaigns are intended to seed genuine application testing opportunities and attract testers. No guarantee that every recruited developer will qualify, redeem or publish. Reserve funds before issuing credits; count only genuine verified apps and active developers toward milestone reporting. Track invitations, beta participation, qualification, credit issuance/redemption, and campaign activation separately. Do not require favorable feedback. No live awards until funded and authorized.
