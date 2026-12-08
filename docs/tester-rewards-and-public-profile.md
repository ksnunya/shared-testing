# Tester rewards and professional public profiles

## Approved feature requirements
Award tester reward points for every completed campaign, including documented blocking crashes recognized as completed testing. Keep points separate from compensation and from the temporary cash referral promotion (see referral-promotion.md). Support points history, rewards/raffles and special campaign offers using points together with professional rating. Provide a shareable public professional profile link for testers who want to demonstrate testing experience to employers or clients.

## Points ledger
Record one completion award per eligible tester enrollment, idempotently; repeated submission, retries or payment events must not duplicate awards. Track lifetime earned points separately from available points and redemption history. Corrections require reason and audit record. Never reduce earned eligibility solely because a tester redeems points. Proposed starting award is 100 points per campaign; admin may configure future awards. No cash value at launch. Point amounts, redemption rules and special offer thresholds are configurable proposals, not fixed user-approved values. Standard campaigns remain open under existing participation rules. Do not activate special eligibility restrictions until authorized.

## Rewards
Dashboard shows points, lifetime total, reward history and special offers. Raffles are a planned use of points, not authorized for live launch until applicable promotion/raffle laws, prize funding, eligibility, official rules, free entry options where required, and Stripe restrictions have been reviewed. Do not implement paid entries, cash conversion or actual prize draws in demo. Do not conflate reward points with earned compensation.

## Shareable tester profile
Optional public profile with stable shareable URL and copy link control, public preview and enable/disable visibility. Proposed route /tester/1010 (actual production domain TBD). Display consented name or tester ID, personal icon, professional headline, bio, skills, supported testing platforms, completed campaign count, rating and rating count, verified category scores, on-time completion rate and optional lifetime points. New testers are labeled New Tester rather than zero-rated. Distinguish self-reported skills from platform-verified statistics; statistics are derived from records and cannot be manually edited. No email, compensation, private survey/evidence, dispute history, confidential app details or other private records on public profile. Campaign names only if public and authorized for disclosure. Disable public access when profile is unpublished; use server-side allowlisted public fields, not private records. Do not expose private details through public endpoints or predictable sequential IDs. Public profile can be shared on resumes, LinkedIn, Handshake and other professional portfolios. No actual public user data in fictional design preview.

## Verification
Test one award per completion, crash completion eligibility, no duplicate awards, audited corrections, balance/lifetime distinction, special offer eligibility, public link visibility and revocation, and exclusion of sensitive fields. Reward amounts and thresholds remain configurable until approved; real raffles remain disabled pending review.

## Future employment pathway

Future growth initiative: if the platform gains traction, Shared Testing may offer paid staff roles to reliable, high-performing testers to maintain platform activity and operational coverage. This is a future possibility, not a current job opening or employment guarantee. Consider verified ratings, consistency, on-time completion, evidence quality and relevant skills rather than points alone. Use human review and a separate voluntary hiring process; no automatic employment selection, no penalty for declining an offer. Staffing, shifts, compensation and classification remain undecided.



## Reward total visibility
A tester's personal reward point totals (available balance and lifetime total) are displayed only on their own tester dashboard. Remove personal totals from public profiles, other user-facing screens and developer views. Keep the dedicated leaderboard accessible only from the menu; period-specific ranking scores are leaderboard statistics, not personal reward balance widgets. Retain the internal ledger and authorized administrative access for auditing. This supersedes any earlier public-profile lifetime-points display proposal.

## Tester privacy and noncompetitive progress
Do not implement or expose a tester leaderboard, period rankings, competitive points standings or associated navigation, API or public rank. Retain private personal points, individual ratings, verified profile statistics and ordinary campaign access for new and experienced testers. Separate developer achievement icons are unaffected.

## Tester profile icon
Optional tester-selected PNG, JPEG or WebP icon, maximum 1.5 MB, recommended square 512 × 512. Center above public tester identity, with preview, replace, remove and default tester ID fallback. Separate from earned rating icon. Public exposure only with profile consent; server validates decoded image, strips metadata, and enforces owner-only edits. Demo stores the image in the current browser only, not a public upload.

## Clickable achievement evidence on tester profiles
Place earned category titles on the tester profile, with track, level, icon and contributing campaign count. Clicking a title expands the campaigns that contributed to its verified category rating. On the tester's private profile show the campaign name/ID and finalized campaign score. On consented public profiles show only campaign names/IDs and scores explicitly authorized for public disclosure; otherwise show a non-identifying contribution summary. Do not expose confidential campaigns, payment amounts, survey evidence, developer communications, private app details or disputes. Pending/unreviewed campaigns do not contribute. A campaign may contribute to multiple tracks only under approved classification rules; do not duplicate within a track. The demo displays labeled fictional Bug Hunting and Software QA examples; unearned tracks are hidden. Exact level thresholds and campaign qualification criteria remain pending owner approval. Do not imply actual achievements are earned before verification.
