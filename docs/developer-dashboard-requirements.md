# Developer dashboard requirements

Accepted design baseline from the Shared Testing design review. Existing approved rules in tester-dashboard-requirements.md remain authoritative. Do not reopen accepted designs merely because the user moved on without explicit approval; incorporate requested changes and commit accepted requirements as work progresses.

## Dashboard overview
Developer-only navigation: Overview, My Applications, My Campaigns, Survey Builder, Manage Testers, Review Submissions, Payments, Profile Customization, Support, Settings.
Dashboard metrics: published applications, active campaigns, active testers, submissions to review, approved unpaid compensation, crash reports.
Campaign table displays application icon/name, participant count and capacity, status and budget. Provide campaign creation and management entry points.
Review queue includes survey submissions, crash reports, participant management and cases requiring action. Profile customization opens the developer's private branding editor and public profile preview.

## Application and profile management
Manage own applications, builds, access instructions and published campaigns. Application icons and personal icons maximum 1.5 MB each; PNG/JPEG/WebP, preview, replace/remove and fallback icon. Public developer profile supports display name, biography, logo, banner, accent color, professional links, featured applications and public campaign listings. Do not expose private developer dashboard, drafts, internal assessments or sensitive financial or tester data publicly.

## Campaign and participant management
Open participation at launch, maximum three active campaigns per tester across platform. Display each participant's individual enrollment time, 48-hour grace-period expiry, survey submission unlock, deadline and progress. Developer removal within 48 hours requires a single selected reason; Other requires text. No tester rating penalty for grace-period removal. Later removals require administrative review. Ending a campaign also requires a reason. Notify affected participants, retain audit trail and preserve payment obligations. No removal to evade earned compensation. First survey submission locked until 48 elapsed hours from enrollment, except documented crash reports.

## Submission and crash review
Provide review queue with submitted answers, evidence (screenshot), device and operating system, app version, timestamps and campaign requirements. Every submitted survey gets a standardized rating checklist: testing accuracy, evidence quality, completion and thoroughness, following instructions, timeliness. Developer selects 1–5 or N/A for each criterion; percentage weights are not displayed on the rating page. Internal weights are 30%, 25%, 20%, 15%, 10% respectively; normalize applicable weights. Scores below 3 require reason and evidence; N/A requires explanation. Average valid survey ratings for campaign rating and valid finalized campaign ratings for tester reputation.
A sufficiently documented blocking crash is a completed testing outcome eligible for full contracted compensation; release active slot and enter payment review. No penalty for application failure, no requirement to finish inaccessible survey. Review crash evidence even during grace period; use N/A for inaccessible criteria. Developer or administrator approval moves compensation to pending payment. Preserve evidence and allow administrative dispute review.

## Payments
Separate submissions/compensation awaiting review, approved unpaid compensation and confirmed paid compensation. Show own campaign obligations, tester, amount, approval date, paid date, transaction reference and dispute status as applicable. Never mark funds paid without confirmation. Campaign funding, platform fee and payment initiation deadlines are established in payment-policy.md; actual payout rail and production processor configuration require verification. No live payment functionality in demo.

## Navigation and security
Visible Back button in each workspace returns to originating screen without submitting; preserve drafts, warn on save failure and allow retry or explicit discard. Separate tester, developer and administrator menus. Enforce roles and ownership on backend/API and data queries; deny unauthorized direct URLs. Developer can access only their own private applications, campaigns and assigned submissions, not other developers' private records or tester compensation history. Public profiles and campaigns remain accessible as appropriate.
Referral program deferred. Use fictional data in design review; no live registration, messages or payments. Production implementation and acceptance tests are still required.

## Scope of acceptance
This document commits the developer dashboard layout and established workflows. Detailed campaign scheduling, survey frequency, survey builder behavior, funding/revenue, account verification and administration policies may still require specification; do not treat these unresolved decisions as reasons to reopen the dashboard design.

## Related policy documents
Apply payment-policy.md, admin-dashboard-requirements.md, developer-rating-policy.md (developer rating on last survey), participation-policy.md, privacy-policy.md and terms-of-service.md. These supplement this document and supersede any older statement that the campaign funding method, platform fee or review/payment initiation deadlines are undecided. Public legal drafts require review before launch.

## Participant communications
Provide a Message Tester button in participant management, submission review and relevant payment/crash review views. Restrict conversations to the developer's own campaign and enrolled tester. Support replies, timestamps, unread indicators, notifications and retained conversation history. Show 72-hour review and subsequent 72-hour payment initiation deadlines and overdue indicators. Authorized administrators may review case-related communication. Do not expose private contact details or permit cross-campaign unauthorized access. Demo uses fictional messages only.

## Compact communication controls
Use a compact inline Message Tester button beside the participant name in existing participant, submission and payment rows/details. Do not use oversized standalone communication cards. Show a small unread indicator and open the conversation on demand. Preserve accessible labels, keyboard access and adequate touch targets.

## Communication control refinement
Use a compact icon-only message control immediately adjacent to the person's name, with a small unread count when applicable. Accessible label and tooltip must identify Message Developer or Message Tester as appropriate. Maintain adequate touch target; no full-width button, dedicated card or unnecessary horizontal expansion. This supersedes previous text-button presentation, not messaging functionality.

## Tester identification
Display a unique four-digit tester ID (preserve leading zeros) followed immediately by the tester's email address in authorized tester account and developer participant views. Keep the compact message icon adjacent. Email visibility is limited to the tester, developers managing that tester's campaign, and authorized administrators; do not expose it on public profiles or unrelated campaign listings. This supersedes earlier email non-disclosure language for these specific authorized views only. Use a separate immutable internal identifier for database relationships; never use the four-digit display ID as authentication. Assign tester display IDs sequentially starting at 1010, then 1011, 1012, and so on through 9999. This provides 8,990 distinct IDs. Allocate atomically to prevent duplicates; do not silently reuse IDs or extend the format if capacity is reached.

## Docs navigation
Add a dedicated Docs section with developer guides for application/campaign creation, survey building, participant management, rating reviews, crash compensation, payment timelines, messaging, support and platform policies. Show only role-appropriate documentation; retain existing private workspace access restrictions.


## AI Agent Evaluation
Support the campaign category and evaluation workflows in docs/ai-agent-evaluation.md. Category is distinct from distribution platform; reuse existing campaign policies. Add to acceptance testing.

## Developer beta participation incentive
Offer qualifying developer beta testers up to $100 toward one free campaign in exchange for helping test Shared Testing. This is operator-funded promotional campaign credit, not cash, not a withdrawable wallet and not a recurring entitlement. Proposed controls: one award and one redemption per verified developer account, require genuine beta participation and administrator approval regardless of positive or negative feedback, reserve startup funds before issuance, apply credit at campaign checkout, record credit usage and prevent duplicate redemption atomically. Unused credit does not carry to a second campaign; if campaign total exceeds $100, disclose the balance payable before confirmation. Tester compensation and payment obligations remain unchanged. Exact qualifying activities, expiration and whether the credit covers the platform fee as well as tester budget remain to be finalized; proposed default is up to $100 of total checkout cost inclusive of fee, with no charge for a qualifying campaign costing $100 or less. No live credit issuance or actual funding during initial synthetic beta; activate only with approved budget and terms. Track promotional costs separately from developer funding, tester compensation and referral reserves.

## Approved authentication override
All tester, developer and administrator accounts must sign in using Google or Apple identity providers only (OAuth 2.0/OpenID Connect). No Shared Testing email/password registration, login, password storage or password reset. Email may still be used for notifications and account contact, not as a standalone authentication method. Identify users by verified issuer and subject, not email alone; support Apple private relay addresses. Never automatically merge accounts based solely on matching email. Require explicit authenticated account linking and prevent duplicate tester identities. Use authorization code flow with PKCE where supported, state, nonce, validated tokens and secure server sessions. Admin access requires explicit server-side role assignment and additional strong authentication controls; signing in with Google or Apple never grants admin privileges automatically. Account recovery is through the identity provider or verified support process. Synthetic beta login must be isolated and unavailable in production. Provider credentials and callback URLs must be configured securely before live sign-in. This supersedes previous password-based authentication requirements.
