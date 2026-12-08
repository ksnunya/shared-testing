# Tester dashboard requirements

Approved product baseline, December 7, 2026. Preserve approved requirements unless explicitly changed. This document specifies behavior; it does not certify implementation. Public demo uses fictional data only, no live registration, messages or payments.

## Dashboard and discovery
Show available campaigns, active assignments, completed campaigns, tester rating, earnings, bookmarks, crash reporting, notifications and profile/settings. Search by developer, app or campaign; filter by platform, compensation, category, testing type and estimated duration; sort by newest, compensation, closing date or developer. Bookmark without reserving a slot. Maximum three active campaigns per tester, enforced atomically. Release slot on final submission or withdrawal/removal; payment review does not occupy a slot.

## Earnings
Show Total Paid Across Campaigns (confirmed payments only) and Pending Payment (developer or administrator approved but unpaid). No available/withdrawable balance. Payment history includes campaign, developer, amount, approval date, paid date and transaction reference. Under review, pending payment, paid, disputed and rejected are distinct states.

## Developer branding and public profiles
Developers upload application icons and personal icons, maximum 1.5 MB each, PNG/JPEG/WebP, recommended 512x512, preview, replace/remove, fallback icon. Validate upload type and size server-side. Developer personal icon opens public profile with display name, logo, banner, biography, professional links, accent color, featured apps and public campaigns. Keep private admin dashboard separate. No private campaigns, drafts, tester personal data, internal assessments or payment account details exposed. Branding cannot hide required navigation, campaign requirements, payment disclosures or reporting controls.

## Participation
Open enrollment initially; rating eligibility deferred until platform is established, configurable later. Each enrollment has independent 48-hour grace period from join timestamp. Tester may withdraw without rating penalty during grace; developer may reject within grace with required reason and no tester rating penalty. After grace, withdrawal may affect rating; developer removal requires administrative review. Developer removal and early campaign ending require one reason, with required explanation for Other. Notify affected tester, preserve audit history and allow dispute. Existing payment obligations must not be automatically canceled. Prevent removal from being used to evade earned compensation.
Display per-campaign dynamic timeline: joined, grace expiry/day three, submission unlock, deadline, countdown and survey progress. Notify on unlock. Final/first survey submission blocked until exactly 48 elapsed hours after join; drafts and evidence may be saved immediately. Enforce server-side as well as UI; campaign deadlines must permit the submission window. Crash reports exempt from survey lock.

## Testing workspace
Side-by-side application and survey when supported; adjustable width slider (35–65%, default 50%). For unsupported embedding/native apps provide separate windows or operating system split-screen fallback. Autosave, resume, question navigation, required answers, evidence and final review. Label attachment control exactly “Attach evidence (screenshot)”. Allow screenshots and recordings where relevant, linked to questions, and bug reports. Assessment categories: functionality, usability, reliability, performance, compatibility, accessibility, correctness and user experience. App assessment score distinct from tester professional rating. Preserve separate independent assessment/funding process.

## Crash reporting
Prominent dashboard action “Report Application Crash”, accessible even if tested app cannot launch or workspace is unavailable. Tester instructions: capture screenshot of error/crash and submit via dashboard; alternative evidence if screenshot impossible. Select active campaign and one reason (failed launch, unexpected close, frozen, repeated crash, installation failure, inaccessible feature, Other with text). Include steps, screenshot/evidence, device and app version, and whether completion is blocked. Developer can review report and saved progress, request evidence, provide fix, approve testing credit or refer for review. No automatic rating penalty for app failure. Statuses: submitted, under review, additional evidence requested, fix available, testing credit approved, pending payment, paid, disputed. Full versus partial crash compensation remains open; do not silently select a policy.

## Disputes and support
Exactly one primary category required, including Other with required free text. Dispute categories: approved payment not received, unfair rejection, unfair removal, incorrect compensation, unfair rating, developer misconduct, changed requirements, Other. Support categories: app access, technical issue, campaign clarification, account, payment information, inappropriate content, Other. Include related campaign where applicable, details, evidence, unique case number, date, assigned admin and status history. Statuses submitted, under review, awaiting response, resolved, closed.

## Deferred features
Referral program deferred. Do not display referral controls, track referral bonuses or implement referral payments in the initial release. Revisit only when explicitly approved.

## Tester profile and notifications
Personal icon, bio, skills, available devices and OS, experience, professional rating and completed campaigns. Developers cannot see tester's previous compensation. Notifications for campaign invitations, deadlines, revisions, participation changes, survey unlock and payments.

## Verification before public production
Test concurrent join limit, grace boundaries and submission lock, early crash report, removal reason validation, bookmarks, split width and fallback, draft persistence, upload size/type checks, public/private data isolation, payment status totals, single-category support validation. Do not represent demo controls as live functions. No production release until functionality is verified. Record later approved changes in Git.

## Workspace navigation
Every workspace must have a visible Back button to return to its originating screen without submitting, withdrawing, or changing enrollment or rating. Save draft progress before leaving; if saving fails, warn and allow retry or explicit discard. Resume saved work on return. Apply to tester, developer and administrator workspaces; keep Back distinct from Submit and Quit campaign.

## Role specific navigation and access
Authenticated testers see only tester navigation and workspace controls; developers see only developer navigation and workspace controls. Administrators have a separate administrative interface. Never expose another role's private menus, dashboard, actions or records to unauthorized users. Enforce role and resource ownership checks on server/API routes and data queries, not merely by hiding UI. Direct URL access to unauthorized workspaces must be denied. Public developer profiles and published campaigns remain visible to testers as approved. If multiple roles are supported later, require explicit authorized role switching; do not combine private menus. A design review may use an explicitly labeled external role selector to inspect fictional screens, but production must not offer unauthorized switching. Verify cross-role navigation, direct URL/API access and private record isolation in acceptance tests.
