# Campaign creation requirements

Accepted design from browser review; do not reopen the layout for approval. Existing tester and developer requirements apply.

## Create campaign
Select an existing application or add a new application. Capture campaign title, platform, application build/version, application access instructions or link, device/OS requirements, testing instructions, tester capacity, compensation per tester, deadline and estimated duration. Support application icon upload (maximum 1.5 MB, PNG/JPEG/WebP). Display a draft save action and navigation to survey builder. Show campaign duration and survey schedule settings where required; specific scheduling defaults and frequencies must not be inferred as approved if not specified. Preserve drafts and provide Back without submission. Validate required fields before publication and show a summary of campaign terms. Do not publish a real campaign or collect funds in the demo.

## Mandatory rules
Open participation initially; maximum three active campaigns per tester across platform. Individual 48 hour grace period from enrollment. First survey submission after 48 elapsed hours, but drafts and crash reports available immediately. Ensure enrollment and deadlines permit the required submission window. Require reason for participant removal or campaign ending, with Other text; preserve payment obligations, notify affected users and retain audit trail. Documented blocking crash counts as completed testing at full compensation. Apply per-survey rating checklist with internal weights hidden from developer rating page and average survey scores for campaign rating. Bookmarks do not reserve a place.

## Survey builder design
The reviewed interface includes survey title, assessment category, question prompt, answer type (yes/no, rating 1–5, single choice, multiple choice, text), required/optional setting, screenshot evidence setting (optional, required, not requested), Add Question and Save Survey. Categories: functionality, usability, reliability, performance, compatibility, accessibility, correctness and user experience. Preserve drafts and allow return without submission. These reviewed controls are part of the design baseline; more detailed scheduling or validation behavior may be specified separately.

## Scope
Campaign creation layout and reviewed survey builder controls are accepted. Campaign funding, fee and payment initiation deadlines are established in payment-policy.md. Actual payout rail, production processor configuration and unestablished scheduling rules remain open. No implementation or production functionality is certified by this document.

## Related policy documents
Apply payment-policy.md, admin-dashboard-requirements.md, developer-rating-policy.md (developer rating on last survey), participation-policy.md, privacy-policy.md and terms-of-service.md. These supplement this document and supersede any older statement that the campaign funding method, platform fee or review/payment initiation deadlines are undecided. Public legal drafts require review before launch.


## AI Agent Evaluation
Support the campaign category and evaluation workflows in docs/ai-agent-evaluation.md. Category is distinct from distribution platform; reuse existing campaign policies. Add to acceptance testing.
