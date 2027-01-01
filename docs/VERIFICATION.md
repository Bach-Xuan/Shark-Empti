# VERIFICATION MATRIX

<strong>SHARK EMPTI · V2.2.0</strong>

Find an ID in the [audit report](AUDIT_REPORT.md), then use the corresponding row to identify the **expected behaviour** and **supporting evidence**. See [product requirements](PRD.md) for acceptance criteria and [validation](VALIDATION.md) for test conditions and limitations.

**Find a check** · [Initial findings](#initial-findings) · [Defects](#defects) · [Code quality](#code-quality) · [Performance](#performance) · [Validation gaps](#validation-gaps)

Each row describes an **expected result**. A linked test identifies what to run. *Its presence alone does not establish a pass.* For [open findings](AUDIT_REPORT.md#unresolved-findings), compare the recorded environment with the [acceptance criteria](VALIDATION.md#recovery-and-browser-scope).

## INITIAL FINDINGS

| ID | Verification condition | Evidence or inspection target |
|---|---|---|
| M01 | Bound each call and end polling when a lease never settles. Keep the same model across retries. | [ai-client](../tests/ai-client.test.ts) · [openrouter](../tests/openrouter.test.ts) · [outage handling](../tests/integration/ai-security.test.ts) |
| F01 | Reject missing credentials and invalid admission before reserving a provider attempt. | [ai-security](../tests/integration/ai-security.test.ts) · [ai-generation-route](../tests/ai-generation-route.test.ts) |
| F02 | Deny malformed owner writes and validate the permitted profile fields. | [firebase.rules](../tests/firebase.rules.test.ts) · [profile-schema](../tests/profile-schema.test.ts) |
| F03 | Persist completed answers when optional fields are absent. | [quiz-lifecycle](../tests/quiz-lifecycle.test.tsx) · [history-schema](../tests/history-schema.test.ts) |
| F04 | Treat prototype names as ordinary topic identifiers. | [stats-utils](../tests/stats-utils.test.ts) |
| F05 | **Skill averages.** Include a measured `0` in the denominator. Exclude missing and invalid legacy values only for the affected skill. | [stats-utils](../tests/stats-utils.test.ts) |
| F06 | Reject inconsistent options, counts and out-of-range scores. | [ai-validation](../tests/ai-validation.test.ts) · [ai-flows](../tests/ai-flows.test.ts) |
| F07 | Keep draft text until acknowledgement and replay one logical creation. | [forum-client](../tests/forum-client.test.ts) · [forum-draft](../tests/forum-draft.test.tsx) · [community](../tests/integration/community.test.ts) |
| F08 | Wait for accepted grading and request feedback once per review. | [arena-detail](../tests/arena-detail.test.tsx) · [arena-lifecycle](../tests/arena-lifecycle.test.tsx) |
| F09 | Require a ready owner and bind retry identity to that owner. | [arena-lifecycle](../tests/arena-lifecycle.test.tsx) · [arena-create](../tests/arena-create.test.tsx) |
| F10 | Keep progress attached to the same task across translation and reordering. | [roadmap-identity](../tests/roadmap-identity.test.ts) · [roadmap-checks](../tests/roadmap-checks.test.tsx) |
| F11 | Stop acquired tracks on cancellation, startup failure and teardown. | [camera](../tests/camera.test.tsx) · [focus-tracker-session](../tests/focus-tracker-session.test.ts) |
| F12 | Keep actionable public error codes and withhold internal messages. | [arena-detail](../tests/arena-detail.test.tsx) · [app-error](../tests/app-error.test.ts) |
| F13 | Compare both catalogues and exercise named keyboard controls. | [i18n](../tests/i18n.test.ts) · [accessibility-responsive](../tests/e2e/accessibility-responsive.spec.ts) |
| F14 | Report failure on missing clipboard support or rejected writes. | [clipboard](../tests/clipboard.test.ts) · [result-clipboard](../tests/result-clipboard.test.tsx) |

## DEFECTS

| ID | Verification condition | Evidence or inspection target |
|---|---|---|
| D01 | **Arena submissions.** Reuse the submission ID on a network retry. Assign a new ID when the learner deliberately retakes the exam. | [arena-lifecycle](../tests/arena-lifecycle.test.tsx) |
| D02 | Preserve stored math escapes through rendering. | [math-text.tsx](../src/components/math-text.tsx) · [remediation-contracts](../tests/remediation-contracts.test.tsx) |
| D03 | Retain dirty biography text across delayed snapshots and failed saves. | [profile-bio](../tests/profile-bio.test.tsx) |
| D04 | Toggle each session once and require an explicit choice when selected rows disappear. | [report-selection](../tests/report-selection.test.tsx) · [profile-report](../tests/profile-report.test.tsx) |
| D05 | Discard obsolete validation after the setup or language changes. | [setup-lifecycle](../tests/setup-lifecycle.test.tsx) |
| D06 | Keep the edit dialog and its text available after a rejected update. | [forum-edit](../tests/forum-edit.test.tsx) |
| D07 | Deny orphan reads and resume cleanup after hiding the parent. | [API races](../tests/integration/api.test.ts) · [firebase.rules](../tests/firebase.rules.test.ts) |
| D08 | Open the coach with the selected review question. | [arena-detail](../tests/arena-detail.test.tsx) |
| D09 | Check multi-page print flow and tabular evidence in both languages. | [report-print.browser](../tests/report-print.browser.test.tsx) · [profile-report](../tests/profile-report.test.tsx) |
| D10 | Translate feedback and show the diagnostic code once. | [error-toast](../tests/error-toast.test.tsx) |
| D11 | Measure emitted typography and breakpoints at five viewport widths. | [accessibility-responsive](../tests/e2e/accessibility-responsive.spec.ts) |
| D12 | Preserve early eligibility and preference input during hydration. | [app](../tests/e2e/app.spec.ts) · [preferences](../tests/preferences.test.tsx) |
| D13 | Require authenticated key verification and distinguish it from model listing. | [openrouter-health](../tests/openrouter-health.test.ts) |
| D14 | Keep an early draft while authentication resolves and isolate the next owner. | [forum-draft](../tests/forum-draft.test.tsx) |
| D15 | Compute elapsed time from the server session. | [community](../tests/integration/community.test.ts) · [arena-scoring](../tests/arena-scoring.test.ts) |
| D16 | Apply duration tie-breaking before taking the leading ranks. | [Tied scores](../tests/firebase.rules.test.ts) · [leaderboard query](../src/lib/arena-leaderboard.ts) · [firestore.indexes.json](../firestore.indexes.json) |
| D17 | Describe the first eligible non-author bonus consistently in both languages. | [Arena copy](../src/lib/i18n/ui.ts) · [api](../tests/integration/api.test.ts) |
| D18 | Merge concurrent day entries without replacing the activity map. | [user-activity](../tests/user-activity.test.tsx) |
| D19 | Associate failure stages with incident identifiers and public error envelopes. | [ai-attempt-route](../tests/ai-attempt-route.test.ts) · [server-api](../tests/server-api.test.ts) |
| D20 | Limit canonical entries and discovery links to approved public pages. | [discovery](../tests/discovery.test.ts) |
| D21 | Provide localized recovery navigation and a usable focus path. | [recovery-page](../tests/e2e/recovery-page.spec.ts) |
| D22 | Inspect both avatar wrappers and check the rendered owner name in English and Vietnamese, including the initials fallback. | [Profile](../src/app/profile/page.tsx) · [browser](../tests/e2e/platform-accessibility.spec.ts) |
| D23 | Deny non-owner access to private profile fields. | [firebase.rules](../tests/firebase.rules.test.ts) · [community-privacy](../tests/integration/community-privacy.test.ts) |
| D24 | Withhold answer keys and replay a graded submission without granting another reward. | [api](../tests/integration/api.test.ts) · [firebase.rules](../tests/firebase.rules.test.ts) |
| D25 | Prevent direct removal of protected balances and exercise managed deletion. | [firebase.rules](../tests/firebase.rules.test.ts) · [account-data](../tests/integration/account-data.test.ts) |
| D26 | Use matching bounds for exam input and the persisted projection. | [remediation-contracts](../tests/remediation-contracts.test.tsx) · [arena-create](../tests/arena-create.test.tsx) · [public-firestore-schema](../tests/public-firestore-schema.test.ts) |
| D27 | Attach recovered feedback to the original record without replacing answers. | [result-feedback-recovery](../tests/result-feedback-recovery.test.tsx) · [learning-writes](../tests/integration/learning-writes.test.ts) |
| D28 | Inspect names, landmark structure and contrast on rendered pages. | [platform-accessibility](../tests/e2e/platform-accessibility.spec.ts) |
| D29 | Distinguish an empty page from a failed or silent listener and allow retry. | [paged-collection](../tests/paged-collection.test.tsx) |
| D30 | Wait for a usable owner profile and permit initialization retry. | [profile-bootstrap](../tests/profile-bootstrap.test.tsx) |
| D31 | Restore valid same-tab progress and reject stale or foreign drafts. | [learning-drafts](../tests/learning-drafts.test.tsx) · [draft-recovery](../tests/e2e/draft-recovery.spec.ts) |
| D32 | Review the installed lock and exercise affected CLI consumers. | [dependency-audit](../tests/dependency-audit.test.ts) · [dependency-overrides](../tests/dependency-overrides.test.ts) |
| D33 | **Numeric equivalence.** Grade `-1,5` against `-1.5` in both languages. Preserve the learner’s original entry in the saved answer. | [input controls](../tests/numeric-answer.test.tsx) · [playground](../tests/playground.test.tsx) · [ai-flows](../tests/ai-flows.test.ts) · [numeric entry and feedback](../tests/e2e/feedback-recovery.spec.ts) |
| D34 | Constrain sign-in controls and expanded coaching to small viewports. | [accessibility-responsive](../tests/e2e/accessibility-responsive.spec.ts) · [platform-accessibility](../tests/e2e/platform-accessibility.spec.ts) |
| D35 | Reject stale fingerprints and mismatched demo build settings. | [maintenance](../tests/maintenance.test.ts) |
| D36 | Recheck expiry inside the cleanup transaction after a renewal. | [account-jobs](../tests/integration/account-jobs.test.ts) |
| D37 | Reject expired generations across reads, claims, cancellation and finalization. | [ai-security](../tests/integration/ai-security.test.ts) |
| D38 | Reject incomplete Web settings and malformed Admin keys before use. | [firebase-configuration](../tests/firebase-configuration.test.ts) |
| D39 | Enforce revocation checks on authenticated requests. | [server-api](../tests/server-api.test.ts) |
| D40 | Canonicalize nested keys and reject materially different replay bodies. | [receipt-transaction](../tests/receipt-transaction.test.ts) |
| D41 | Expose only public projections and keep owner membership private. | [community-privacy](../tests/integration/community-privacy.test.ts) · [firebase.rules](../tests/firebase.rules.test.ts) |
| D42 | Recheck write guards between bounded child cleanup batches. | [API races](../tests/integration/api.test.ts) |
| D43 | Exclude expired backup work before allocating scheduler capacity. | [account-jobs](../tests/integration/account-jobs.test.ts) |
| D44 | **Deletion during restore.** Accept a deletion after inventory, reconcile the identity and its data on the new target, then verify exclusions before releasing the cutover fence. | [recovery fixture](../scripts/restore-recovery.ts) · [account-jobs](../tests/integration/account-jobs.test.ts) |
| D45 | Exclude moderator identity from another owner’s export and reconcile restored references. | [account-data](../tests/integration/account-data.test.ts) · [account-jobs](../tests/integration/account-jobs.test.ts) |
| D46 | Page private inventory, support owner recovery and restrict receipt-only actions. | [account-jobs](../tests/integration/account-jobs.test.ts) · [account-receipt](../tests/account-receipt.test.tsx) |
| D47 | Wait for a confirmed owner snapshot before enabling edits. | [quick-notes](../tests/quick-notes.test.tsx) · [notes](../tests/notes.test.tsx) |
| D48 | Reject migration under an active backup or author deletion guard. | [community](../tests/integration/community.test.ts) |
| D49 | Start the answering clock after question generation completes. | [quiz-lifecycle](../tests/quiz-lifecycle.test.tsx) |
| D50 | **Four-character limit.** Accept `-1.5`. Reject `-.25`, `1-2` and `-1.25`. Keep `-1,` as an unfinished draft only. Block paste and drop. Require the submit button even after the fourth character. | [numeric-answer](../tests/numeric-answer.test.tsx) · [learning-drafts](../tests/learning-drafts.test.tsx) · [playground](../tests/playground.test.tsx) |
| D51 | **Grading schema.** Reject `confidence` outside `0–1` and feedback longer than `20,000` characters before accepting the grade. | [ai-flows](../tests/ai-flows.test.ts) |
| D52 | Preserve submitted answers and a recovery action when review loading fails. | [arena-detail](../tests/arena-detail.test.tsx) |
| D53 | Lock topic and count during validation and generation. | [playground](../tests/playground.test.tsx) |
| D54 | Respect other active moderation decisions when resolving duplicate reports. | [community](../tests/integration/community.test.ts) · [moderation-queue](../tests/moderation-queue.test.tsx) |
| D55 | Fit multibyte context and complete turns into the coaching byte budget. | [ai-flows](../tests/ai-flows.test.ts) |
| D56 | **Concurrent edits.** Save in one tab while another holds a draft. Keep the second draft on conflict and check the acknowledged revision again before overwriting. | [two tabs](../tests/e2e/notes.spec.ts) · [quick-notes](../tests/quick-notes.test.tsx) · [firebase.rules](../tests/firebase.rules.test.ts) |
| D57 | Discard the closed editor’s dirty state and reopen with the latest snapshot. | [quick-notes](../tests/quick-notes.test.tsx) |
| D58 | **Quoted recall.** Recover a unique omitted exchange in chronological order if it fits the byte budget. Leave ambiguous matches out. | [session history](../tests/coaching-chat.test.tsx) · [ai-flows](../tests/ai-flows.test.ts) |
| D59 | **Same attempt.** Recover missing quiz feedback while a reply is pending. Preserve the transcript and append the reply when it arrives. | [coaching-chat](../tests/coaching-chat.test.tsx) · [result-feedback-recovery](../tests/result-feedback-recovery.test.tsx) |
| D60 | **New attempt.** Clear the transcript and composer on retake. Ignore a late reply from the previous attempt and do not resend its question. | [coaching-chat](../tests/coaching-chat.test.tsx) |
| D61 | **Content Security Policy.** Check production script sources, Firebase connections and the Auth frame. Inspect browser requests for credential exposure. | [content-security-policy](../tests/content-security-policy.test.ts) · [credential-boundary](../tests/e2e/credential-boundary.spec.ts) |
| D62 | Check indexed labels, derived totals and timeouts. Do not infer a category from legacy counts. | [learning-contracts.test.ts](../tests/learning-contracts.test.ts) · [mistakes.ts](../src/lib/mistakes.ts) |
| D63 | Reject a wrong fixed level or a section over 200 characters. Check Mixed distribution separately. | [ai-flows.test.ts](../tests/ai-flows.test.ts) · [question-schema.ts](../src/ai/question-schema.ts) |
| D64 | Reject invalid choices, reversed verdicts and inconsistent practice scores. | [learning-contracts.test.ts](../tests/learning-contracts.test.ts) · [learning-records.ts](../src/lib/learning-records.ts) |
| D65 | Reject unsupported labels, duplicate or missing references, inconsistent counts and score reductions. | [Evidence checks](../tests/ai-flows.test.ts) · [learning-contracts.test.ts](../tests/learning-contracts.test.ts) · [analysis-schema.ts](../src/lib/analysis-schema.ts) |
| D66 | Interrupt a write and remount in the same tab. Retry the original ID and payload without regenerating. | [playground.test.tsx](../tests/playground.test.tsx) · [flashcard-game.tsx](../src/components/playground/flashcard-game.tsx) |
| D67 | Check history without analysis, original labels and known subject fallbacks. | [playground.test.tsx](../tests/playground.test.tsx) · [learning-contracts.test.ts](../tests/learning-contracts.test.ts) |
| D68 | Reverse input order and repeat a label across attempts. Keep the newest distinct insights. | [learning-contracts.test.ts](../tests/learning-contracts.test.ts) · [stats-utils.ts](../src/lib/stats-utils.ts) |
| D69 | Withhold snapshots, token and body reads. Retry and ignore callbacks from the previous subscription. | [arena-detail.test.tsx](../tests/arena-detail.test.tsx) · [learning-contracts.test.ts](../tests/learning-contracts.test.ts) |
| D70 | Recover a lost start, isolate exams and verify elapsed time from the server. Replay a lost submission unchanged. | [arena-detail.test.tsx](../tests/arena-detail.test.tsx) · [quiz-view.tsx](../src/components/quiz-view.tsx) |
| D71 | Force quota exhaustion and worker failure. Release only the barrier owned by the failing backup. | [account-jobs.test.ts](../tests/integration/account-jobs.test.ts) · [store.ts](../src/lib/jobs/store.ts) |
| D72 | Compare decomposed accents, spacing and unaccented input. Check pagination after an empty match. | [learning-contracts.test.ts](../tests/learning-contracts.test.ts) · [page.tsx](../src/app/forum/page.tsx) |
| D73 | Compare both languages with the public projections and owner access rules. | [firebase.rules.test.ts](../tests/firebase.rules.test.ts) · [service.ts](../src/lib/i18n/service.ts) |
| D74 | Submit 50 long multilingual choices. Reject an unlisted choice or premature expiry marker without consuming the attempt. | [Arena submission](../tests/integration/api.test.ts) · [grading](../src/lib/arena-scoring.ts) |
| D75 | Save the attempt once without oversized analysis. Keep the feedback visible in the current review and clear the notice on retake. | [draft recovery](../tests/learning-drafts.test.tsx) · [session persistence](../src/hooks/use-learning-session.ts) |
| D76 | Select a listed `-`, let another question expire and replay the submission. Verify separate verdicts, one reward and an unchanged review. | [Arena UI](../tests/arena-detail.test.tsx) · [submission API](../tests/integration/api.test.ts) · [Practice evidence](../tests/learning-contracts.test.ts) |
| D77 | Vary case and surrounding whitespace in the key. Verify that both a correct selection and a missed answer reveal the same correct option. | [Quiz](../tests/quiz-lifecycle.test.tsx) · [Practice](../tests/playground.test.tsx) |
| D78 | Select a non-default topic, change language and generate a deck. Change language again before retrying the save and compare the record ID and body. | [Playground](../tests/playground.test.tsx) · [Flashcards](../src/components/playground/flashcard-game.tsx) |
| D79 | Submit only `0` for zero. Keep `-0` editable for `-0,5`. Reject invalid keys, completed drafts and writes without consuming the attempt. | [Input](../tests/numeric-answer.test.tsx) · [AI](../tests/ai-flows.test.ts) · [drafts](../tests/learning-drafts.test.tsx) · [writes](../tests/integration/learning-writes.test.ts) · [Arena](../tests/integration/api.test.ts) |
| D80 | Check every score for 1–50 questions. Resume Practice at 23/40 and confirm that both the archive and result show 58%. Replay an older Arena receipt at its original score. | [Scoring](../tests/arena-scoring.test.ts) · [Practice](../tests/playground.test.tsx) · [review](../tests/result-feedback-recovery.test.tsx) |
| D81 | Expand an attempt, prepend a newer row and refresh the original object. Verify that the same ID remains expanded and that removing it leaves other rows closed. | [Dashboard](../tests/dashboard-roadmap.test.tsx) · [history view](../src/components/dashboard-history.tsx) |
| D82 | Reopen the first obsolete zero, reload again and verify that later valid positions survive without resubmitting the obsolete answer. | [Test](../tests/learning-drafts.test.tsx) · [Implementation](../src/lib/learning-drafts.ts) |
| D83 | Read the original key, submit only canonical zero and verify the stored spelling and original session identity. | [Test](../tests/integration/api.test.ts) · [Implementation](../src/lib/arena-keys.ts) |
| D84 | Replay a full write in compact form under the same UUID. Reject changed answers and preserve the original document. | [Test](../tests/integration/learning-writes.test.ts) · [Implementation](../src/app/api/learning/[kind]/[recordId]/route.ts) |
| D85 | Reject a different fixed level or format, missing skill evidence and mismatched mistake labels. Keep older history readable. | [Test](../tests/integration/learning-writes.test.ts) · [Implementation](../src/lib/learning-records.ts) |
| D86 | Replay the same request after expiry, then use a fresh UUID. Confirm a full practice clock, no ranking and no coins. | [Test](../tests/integration/api.test.ts) · [Implementation](../src/app/api/arena/[examId]/start/route.ts) |
| D87 | Compare answer surfaces in both themes and enter `-0.5` without moving the submit button or submitting an incomplete zero. | [Test](../tests/numeric-answer.test.tsx) · [Implementation](../src/components/dashboard-history.tsx) |
| D88 | Restore a hidden post while its author or a member of a legacy like list has a pending deletion. Verify a conflict without side effects, then scrub the snapshot and retry with unrelated deletions still active. | [Moderation](../tests/integration/community.test.ts) · [Archive coverage](ACCOUNT_OPERATIONS.md#archive-coverage) |
| D89 | Verify `parse5` 8.1.1 in the development dependency tree, retain unrelated parser versions and run the advisory gate and component suite after a clean install. | [Lockfile](../package-lock.json) and [dependency audit](../scripts/dependency-audit.mjs) |
| D90 | Place transient notices after the Forum toolbar and post actions. Finish loading reactions between press and release, then open the composer or return to the list. | [Component regression](../tests/forum-edit.test.tsx) and [browser publication](../tests/e2e/audit-fixes.spec.ts) |
| D91 | Verify `es-toolkit` 1.54.0 and `hono` 4.13.28 against their parent ranges. Check registry evidence, chart rendering and the local Emulator suites. | [Lockfile](../package-lock.json) and [dependency audit](../scripts/dependency-audit.mjs) |
| D92 | Simulate a stalled read and an outage after two pages. Retry the same cursor. Discard rows after denial or owner change. | [Continuation and denial](../tests/paged-collection.test.tsx) |
| D93 | Reject restore for a locked or journaled author and publish only anonymized identity after scrubbing. | [Moderation transactions](../tests/integration/community.test.ts) |
| D94 | Suppress arbitrary remote avatar URLs on publication and when reading legacy records. | [Public readers](../tests/public-firestore-schema.test.ts) · [Publication](../tests/integration/service-consent.test.ts) |
| D95 | Deny direct profile writes and require consent, validated input and user and global budgets for changes. | [Rules](../tests/firebase.rules.test.ts) · [Profile API](../tests/integration/service-consent.test.ts) |
| D96 | Reject missing, expired and disabled grants and tokens predating the cutoff. Check renewal, failed Auth revocation, retry with a prior token and account deletion. | [Rules](../tests/firebase.rules.test.ts) · [Renewal](../tests/session-access.test.ts) · [Deletion](../tests/integration/account-jobs.test.ts) · [Revocation](../tests/integration/service-consent.test.ts) · [Operator limits](ACCOUNT_OPERATIONS.md#firestore-session-access) |
| D97 | Inspect actual script elements and nonce attributes across case, quoting and embedded delimiters. | [Parser tests](../tests/rendered-scripts.test.ts) · [Production checks](../scripts/production-smoke.mjs) |
| D98 | Compare CO with Co and verify NFC equivalence. | [Learning evidence](../tests/learning-evidence.test.ts) |
| D99 | Distinguish a measured zero from an empty list and from historical counts. | [Learning evidence](../tests/learning-evidence.test.ts) |
| D100 | Compare sparse and cumulative samples and retakes with shuffled options. | [Learning evidence](../tests/learning-evidence.test.ts) |
| D101 | Reject repeated, unanswered, expired and out-of-range references and mismatched stored counts. | [Learning evidence](../tests/learning-evidence.test.ts) · [Feedback](../tests/ai-flows.test.ts) |
| D102 | Check recovery, ignored timeouts and relapse. | [Learning evidence](../tests/learning-evidence.test.ts) · [Practice](../tests/playground.test.tsx) |
| D103 | Compare recurrence and template diversity with reordered inputs. | [Learning evidence](../tests/learning-evidence.test.ts) · [Practice](../tests/playground.test.tsx) |
| D104 | Compare equal labels across grades and verify scope in both requests. | [Learning evidence](../tests/learning-evidence.test.ts) · [Practice](../tests/playground.test.tsx) |
| D105 | Check one long item, the UTF-8 limit and the omission notice. | [Learning evidence](../tests/learning-evidence.test.ts) · [Practice](../tests/playground.test.tsx) |
| D106 | Check the latest assessment and overlapping claims within a single assessment. | [Learning evidence](../tests/learning-evidence.test.ts) |
| D107 | Compare small and large samples without AI and open the roadmap. | [Learning evidence](../tests/learning-evidence.test.ts) · [Dashboard interaction](../tests/dashboard-roadmap.test.tsx) |
| D108 | Check ties, timeouts and unknown labels against totals. | [Learning evidence](../tests/learning-evidence.test.ts) |
| D109 | Check rational and percentage equivalence, unit sums, wrong keys and unsupported formats. | [Learning evidence](../tests/learning-evidence.test.ts) |
| D110 | Deliver cached snapshots to the head and continuation, then retry from the last confirmed cursor. | [paged-collection](../tests/paged-collection.test.tsx) |
| D111 | Verify one analysis and one submission, then compare the coaching context with the graded attempt. | [arena-lifecycle](../tests/arena-lifecycle.test.tsx) |
| D112 | Measure fresh, single-session and multi-page accounts, including the active job and activity record. | [integration/account-jobs](../tests/integration/account-jobs.test.ts) · [Batch limits](../tests/worker-batch.test.ts) |
| D113 | Check a positive hit, a miss, ownership and quota settlement during cooldown. | [integration/ai-security](../tests/integration/ai-security.test.ts) |
| D114 | Compare actual dispatch outcomes with failed generations and joined attempts. | [ai-attempt-route](../tests/ai-attempt-route.test.ts) · [Adapter](../tests/openrouter.test.ts) |
| D115 | Evict and reload a selected page, then explicitly narrow the selection and verify the frozen preview. | [profile-report](../tests/profile-report.test.tsx) |
| D116 | Check cached, loading, confirmed empty, failure and inactive subscriptions. | [arena-detail](../tests/arena-detail.test.tsx) |
| D117 | Page through a long chat, minimize and reopen, then change attempts and check recall isolation. | [coaching-chat](../tests/coaching-chat.test.tsx) |
| D118 | Check one tab stop, date and activity labels, arrow movement, touch selection and leap days. | [activity-calendar](../tests/activity-calendar.test.tsx) |
| D119 | Exercise no dialog, one unload prompt, multiple dialogs and failed navigation. | [reload](../tests/reload.test.ts) |
| D120 | Publish a notification in a layout effect before subscription. Verify that it appears without another dispatch. | [Toast lifecycle](../tests/toast-lifecycle.test.tsx) |
| D121 | Find the region by its localized name including F8. Activate the named close button in English and Vietnamese and verify dismissal. | [Error toast](../tests/error-toast.test.tsx) |
| D122 | Stop dispatch after claim. Verify a single credit per matching window and no credit after rollover or duplicate finalization. | [ai-security](../tests/integration/ai-security.test.ts) |
| D123 | Fit only nonadjacent questions. Check original indices and instructions for omitted evidence. | [coaching-chat](../tests/coaching-chat.test.tsx) · [AI_PROMPTS](AI_PROMPTS.md) |
| D124 | Expire the last lease through each route and reread it. Expect one terminal failure with the lease expiry outcome. | [ai-security](../tests/integration/ai-security.test.ts) |
| D125 | Receive a reply while reading an older page, advance through the short tail and return without overlap. | [coaching-chat](../tests/coaching-chat.test.tsx) |
| D126 | Verify one generation before explicit retry, automatic initial Arena analysis and reuse after a failed save. | [result-feedback-recovery](../tests/result-feedback-recovery.test.tsx) · [feedback-recovery](../tests/e2e/feedback-recovery.spec.ts) |
| D127 | Keep 70 rows on an unchanged ISO head. Invalidate on a raw type change, malformed date or nanosecond change. | [history-pagination](../tests/history-pagination.test.tsx) |
| D128 | Compare empty, unanalysed and mixed selections in both languages. Check attempt and error totals in the preview and print output. | [report tests](../tests/profile-report.test.tsx) · [preview](../src/components/profile-report.tsx) · [print](../src/components/profile-print-report.tsx) |
| D129 | Queue a question and check delivery once, cancellation, capacity feedback and reset on a new session. | [coaching-chat](../tests/coaching-chat.test.tsx) |
| D130 | Retry a failed attempt successfully and compare the saved ledger, status and create replay with a legacy error present. | [ai-security](../tests/integration/ai-security.test.ts) |
| D131 | Reject stale sign-in on part and legacy page requests. Reauthenticate and resume the same part while retaining separate status and receipt access. | [account-jobs](../tests/integration/account-jobs.test.ts) · [account-data](../tests/integration/account-data.test.ts) · [account-job-polling](../tests/account-job-polling.test.tsx) |
| D132 | Advance client time past two server deadlines, restore a sleeping tab and expire the job during token retrieval without extra polling. | [owner controls](../tests/account-job-polling.test.tsx) · [server checks](../tests/integration/account-jobs.test.ts) |
| D133 | Compare the same zero-based part in the UI, resumed request, response filename and manifest. Check the separate manifest action. | [download tests](../tests/account-job-polling.test.tsx) · [manifest tests](../tests/integration/account-jobs.test.ts) |
| D134 | Locate the controls by role and name in creation, post and comment editing, biography and learner search. | [create](../tests/forum-draft.test.tsx) · [edit](../tests/forum-edit.test.tsx) · [profile](../tests/e2e/learning-writes.spec.ts) |
| D135 | Change the database without changing the path. Reject late callbacks after a terminal error and recover on explicit retry. Verify local draft continuity on renewal. | [document hook](../src/firebase/firestore/use-doc.tsx) · [document tests](../tests/profile-document.test.tsx) |
| D136 | Install the lockfile, inspect both minimatch 11 consumers and the CLI tar resolution, run the parser, file discovery and archive tests, then refresh the full dependency inventory. | [Compatibility tests](../tests/dependency-overrides.test.ts) · [Inventory](../scripts/dependency-audit.mjs) · [Versions](CONFIGURATION.md) |
| D137 | Deliver a late head after an error or denied continuation, then retry. Verify teardown, row isolation and recovery of transient page errors at the same cursor. | [Paged reads](../tests/paged-collection.test.tsx) · [History](../tests/history-pagination.test.tsx) |
| D138 | Renew the session, ignore cached and late snapshots and block old save callbacks until the current subscription confirms the note. | [Notes](../tests/notes.test.tsx) · [Drafts](../tests/quick-notes.test.tsx) |
| D139 | Block the pre-write read or supply invalid data. Verify that stored bytes and visible progress survive, that errors are localized and that a later valid write succeeds. | [Storage](../tests/roadmap-checks.test.tsx) · [Dashboard](../tests/dashboard-roadmap.test.tsx) |
| D140 | Copy twice within two seconds, complete writes out of order, reject a write and unmount while a write is pending. | [Confirmation lifetime](../tests/result-clipboard.test.tsx) · [Clipboard access](../tests/clipboard.test.ts) |
| D141 | Confirm composed input and hold Enter before sending a chat message. Check the same guard in Profile and hold Space on a Dashboard checkbox. | [Chat](../tests/coaching-chat.test.tsx) · [Profile](../src/app/profile/page.tsx) · [Checklist](../tests/dashboard-roadmap.test.tsx) |
| D142 | Audit the full lockfile after a clean install. Check dependency resolution, nested file exclusions and Emulator startup with the updated CLI dependencies. | [Dependency checks](VALIDATION.md#performance-and-dependency-checks) · [Consumers](../tests/dependency-overrides.test.ts) · [Policy tests](../tests/dependency-audit.test.ts) |

## CODE QUALITY

| ID | Verification condition | Evidence or inspection target |
|---|---|---|
| N01 | Check module ownership and import references against the maintained source tree. | [check-maintenance.mjs](../scripts/check-maintenance.mjs) |
| N02 | Separate persisted records, recoverable drafts and invalid configurations. | [history-schema](../tests/history-schema.test.ts) · [learning-drafts](../tests/learning-drafts.test.tsx) |
| N03 | Check import declarations, ignored artifacts and compiler scope. | [check-maintenance.mjs](../scripts/check-maintenance.mjs) |
| N04 | Compare the served icon with the App Router file and check the icon link in each budgeted route. | [Test](../tests/maintenance.test.ts) · [Implementation](../scripts/production-smoke.mjs) |
| S01 | Verify independent camera lifecycle and report rendering responsibilities. | [focus-tracker-widget](../tests/focus-tracker-widget.test.tsx) · [profile-report](../tests/profile-report.test.tsx) |
| S02 | Apply shared error, time and preference semantics. | [app-error](../tests/app-error.test.ts) · [date-format](../tests/date-format.test.ts) · [preferences](../tests/preferences.test.tsx) |
| S03 | Keep one active session transition and discard stale completions. | [learning-session](../tests/learning-session.test.ts) · [quiz-lifecycle](../tests/quiz-lifecycle.test.tsx) |
| S04 | Recover a failed render and release a rejected mutation. | [error-boundary](../tests/error-boundary.test.tsx) · [remediation-contracts](../tests/remediation-contracts.test.tsx) |
| S05 | Gate learning on acknowledgement while keeping account controls accessible. | [service-consent](../tests/service-consent.test.tsx) · [account-controls](../tests/e2e/account-controls.spec.ts) |
| S06 | Enforce write budgets and page open moderation work independently. | [community](../tests/integration/community.test.ts) · [moderation-queue](../tests/moderation-queue.test.tsx) |
| S07 | Inspect action revision pins and the runner contract. Hosted execution remains separate. | [ci.yml](../.github/workflows/ci.yml) |
| S08 | Check caption sizing, chart labels and keyboard card controls in narrow layouts. | [playground.test.tsx](../tests/playground.test.tsx) · [tailwind.config.mts](../tailwind.config.mts) |
| S09 | Check both commands under the same workflow condition. Verify fresh target and deletion counts separately. | [restore-recovery.ts](../scripts/restore-recovery.ts) · [ci.yml](../.github/workflows/ci.yml) |
| S10 | Compare the report digest and policy with current inputs before relying on an advisory result. | [maintenance.test.ts](../tests/maintenance.test.ts) · [check-maintenance.mjs](../scripts/check-maintenance.mjs) |
| S11 | Stall token, request and body promises. Verify cancellation, timeout cleanup and the existing retry classification. | [Test](../tests/forum-client.test.ts) · [Implementation](../src/lib/authenticated-request.ts) |
| S12 | Reject eager cycles, reverse layer dependencies and forbidden client/server paths. Preserve type-only edges and legal deferred imports. | [Architecture graph](../scripts/lib/architecture.mjs) · [negative fixtures](../tests/maintenance.test.ts) |
| S13 | Typecheck all seven operations. Reject malformed inputs through direct and registered calls and parse once per build. Keep the response schema selected for that input. | [Registry](../src/ai/operation-registry.ts) · [request factory](../src/ai/request-builder.ts) · [AI validation](../tests/ai-validation.test.ts) |
| S14 | Read old and new authenticated parts, reject a changed filename and reproduce the original receipt after signing and encryption keys change. | [Key tests](../tests/jobs.test.ts) · [deletion retries](../tests/integration/account-jobs.test.ts) · [rotation procedure](ACCOUNT_OPERATIONS.md#key-rotation) |
| S15 | Match every locked install script to an explicit boolean decision, including platform-specific entries. Reject missing and stale versions. | [Installation policy](../package.json) · [lockfile validation](../scripts/check-maintenance.mjs) |

## PERFORMANCE

| ID | Verification condition | Evidence or inspection target |
|---|---|---|
| P01 | Bound initial reads and continue from document cursors. | [history-pagination](../tests/history-pagination.test.tsx) · [paged-collection](../tests/paged-collection.test.tsx) |
| P02 | Reuse unchanged math during timer updates and invalidate changed expressions. | [remediation-contracts](../tests/remediation-contracts.test.tsx) |
| P03 | Include each selected coaching exchange once in the bounded provider payload. | [ai-flows](../tests/ai-flows.test.ts) |
| P04 | Expire receipts through bounded retention and preserve live records. | [account-jobs](../tests/integration/account-jobs.test.ts) |
| P05 | Identify heavy chunks and check initial route budgets on a compiled build. | [production-smoke.mjs](../scripts/production-smoke.mjs) |
| P06 | Exercise contested admission, idempotent reactions, worker leases and paged inventory. | [community](../tests/integration/community.test.ts) · [account-jobs](../tests/integration/account-jobs.test.ts) |
| P07 | Page and batch timestamp conversion while preserving the original instant. | [learning-times](../tests/integration/learning-times.test.ts) |
| P08 | Check first-load guest traffic before opening an authentication popup. | [app](../tests/e2e/app.spec.ts) |
| P09 | Defer Profile history until selection and share intent-triggered idle preload with immediate demand. | [history-pagination](../tests/history-pagination.test.tsx) |
| P10 | Reuse listeners after reordering and roll back a rejected optimistic reaction. | [forum-reactions](../tests/forum-reactions.test.tsx) · [forum-reaction-button](../tests/forum-reaction-button.test.tsx) |
| P11 | Bound readiness polling between inference samples and stop work on teardown. | [focus-tracker-session](../tests/focus-tracker-session.test.ts) |
| P12 | Verify ordered pagination locally. The earlier project inventory is recorded separately. | [learning-times](../tests/integration/learning-times.test.ts) · [VALIDATION.md](../docs/VALIDATION.md) |
| P13 | Fit 50 multilingual rows in the byte budget. Preserve verdicts and flag shortened evidence. | [learning-contracts.test.ts](../tests/learning-contracts.test.ts) · [learning-payload.ts](../src/lib/learning-payload.ts) |
| P14 | Read compact and unversioned answers, restore feedback and reject a stale verdict. | [learning-contracts.test.ts](../tests/learning-contracts.test.ts) · [learning-drafts.ts](../src/lib/learning-drafts.ts) |
| P15 | Pack small pages, drain pending paths and restore the correct parent token after processing children. | [backup-inventory.test.ts](../tests/backup-inventory.test.ts) · [backup.ts](../src/lib/jobs/backup.ts) |
| P16 | Keep both dialogs closed, open the error list, then request the next batch and check the expanded attempt identity. | [Test](../tests/dashboard-roadmap.test.tsx) · [Implementation](../src/components/dashboard-history.tsx) |
| P17 | Check chronological ordering, equal timestamps and language-specific dates after switching languages. | [Ordering](../tests/learning-contracts.test.ts) · [Dates](../tests/date-format.test.ts) · [Implementation](../src/lib/date-format.ts) |
| P18 | Search with and without Vietnamese marks, change the subject and refresh the loaded posts. | [Test](../tests/learning-contracts.test.ts) · [Implementation](../src/app/forum/page.tsx) |
| P19 | Verify the UTF-8 ceiling, one content write for repeated flips and recovery after a failed envelope switch. | [Test](../tests/learning-drafts.test.tsx) · [Implementation](../src/lib/draft-storage.ts) |
| P20 | Process 100 large records. Assert the read count, path order and absence of duplicate or missing documents. | [Test](../tests/backup-inventory.test.ts) · [Implementation](../src/lib/jobs/backup.ts) |
| P21 | Compare cold and warm layout shifts and inspect element geometry with the local browser benchmark. | [Comparison](../scripts/performance-comparison.mjs) · [Browser run](../scripts/browser-performance.mjs) |
| P22 | Check that the initial heading precedes the footer on Login, Register, Forum and Arena. Inspect first paint and the sequence of LCP candidates on cold and warm visits. | [HTTP smoke](../scripts/production-smoke.mjs) · [Browser run](../scripts/browser-performance.mjs) · [Providers](../src/components/route-providers.tsx) |
| P23 | Browse without searching, filter by subject, focus and leave a multi-page search, then search across appended and edited rows. Unchanged keys are reused and scheduled work stops on cancellation. | [Test](../tests/learning-contracts.test.ts) · [Search](../src/lib/forum-search.ts) |
| P24 | Edit content during a continuation. Preserve the tail, validation count and end state. Invalidate on a change to membership, timestamp precision or popularity order. | [Pagination](../tests/paged-collection.test.tsx) · [History](../tests/history-pagination.test.tsx) · [Browser](../tests/e2e/community-privacy.spec.ts) |
| P25 | Append ten pages of 50 targets. Check 500 hashes, 23 registrations and 17 live groups, then clear all targets and reject late callbacks. | [Reactions](../tests/forum-reactions.test.tsx) |
| P26 | Index new snapshots, scrub nested IDs and verify missing coverage, cursor replay, overflow and isolation of unrelated records. | [Writers](../tests/integration/community.test.ts) · [Deletion](../tests/integration/account-jobs.test.ts) · [Restore and export](../tests/jobs.test.ts) · [Operations](ACCOUNT_OPERATIONS.md#archive-coverage) |
| P27 | Queue 221 expired rows across two collections. Verify fair service, a 200-record cap, a remaining age marker, a second pass and protection of renewed quotas. | [Retention](../tests/integration/account-jobs.test.ts) |
| P28 | Admit eight concurrent owners, verify identifier-free timing and retry fields, then simulate an SDK abort and confirm the original error propagates. | [Admission](../tests/admission-transaction.test.ts) · [Emulator](../tests/integration/account-jobs.test.ts) |
| P29 | Advance both timer modes. Keep the parent idle between actions, submit once at expiry and retry a failed save with the same results. | [Clock](../src/components/quiz-clock.tsx) · [quiz lifecycle](../tests/quiz-lifecycle.test.tsx) |
| P30 | Preserve each occurrence and display mode. Reuse identical markup only within the current render and bound retained entries and text size. | [Math text](../src/components/math-text.tsx) · [rendering tests](../tests/remediation-contracts.test.tsx) |
| P31 | Count the create and attempt transactions. Verify quota, account locks, consent, recovery and rejection before provider work. | [AI admission](../tests/integration/ai-security.test.ts) · [consent](../tests/integration/service-consent.test.ts) |
| P32 | Advance 26 empty phases in two deliveries. Stop for slow work, populated pages, completion or lease loss. Check durable deletion recovery separately. | [Batch boundaries](../tests/worker-batch.test.ts) · [account jobs](../tests/integration/account-jobs.test.ts) |
| P33 | Keep all three pages on an unchanged ordered head. Change one nanosecond or the owner and verify invalidation. | [History pagination](../tests/history-pagination.test.tsx) |
| P34 | Start a challenge. Check that both ranking subscriptions stop while the exam remains live. Resume Details with a new subscription. | [Arena lifecycle](../tests/arena-lifecycle.test.tsx) · [details](../tests/arena-detail.test.tsx) |
| P35 | Check bounded expiry, eviction, owner and prompt changes, cancellation, error exclusion and one provider dispatch for equivalent concurrent validations. Verify that hits still require admission and a distinct lease. | [Reuse tests](../tests/validation-cache.test.ts) · [ledger](../tests/integration/ai-security.test.ts) |
| P36 | Check message roles, exact byte fitting, quote recall, refreshed feedback and isolation across quiz sessions. | [Prompt tests](../tests/ai-flows.test.ts) · [session tests](../tests/coaching-chat.test.tsx) |
| P37 | Check that only the renderer subscribes. Replace a dismissed toast and verify that stale handles neither schedule removal nor update the new notification. | [Store](../src/hooks/use-toast.ts) · [renderer](../src/components/ui/toaster.tsx) · [lifecycle](../tests/toast-lifecycle.test.tsx) |
| P38 | Verify stable ties, recurrence, corrections, diversity, a 12,000-byte array and one-byte overflow. Inspect the single measurement per candidate and scan per selection. | [Practice selection](../src/lib/practice-context.ts) · [learning evidence](../tests/learning-evidence.test.ts) |
| P39 | Keep the first five distinct bilingual pairs per topic and count older errors and skill evidence. Check that topic identity stays local to each attempt and skill. | [Aggregation](../src/lib/stats-utils.ts) · [scores](../src/lib/skill-scores.ts) · [learning evidence](../tests/learning-evidence.test.ts) |
| P40 | Inspect all four single-field exemptions and confirm date, owner and expiry queries still have their required indexes. Validate deployed performance separately. | [firestore](../firestore.indexes.json) · [CONFIGURATION](CONFIGURATION.md) |
| P41 | Enter Setup without navigation intent. Focus or hover the history destination and verify one reader shared with immediate navigation. | [learning-app](../src/components/learning-app.tsx) · [history-pagination](../tests/history-pagination.test.tsx) |
| P42 | Check independent skill counts, duplicate attempts, changed topics, invalid evidence and legacy scores. | [learning-evidence](../tests/learning-evidence.test.ts) · [skill-scores](../src/lib/skill-scores.ts) |
| P43 | Type in a draft and inspect renders of stable cards. Verify changes in reactions, edit controls and language still reach each card. | [forum-post-card](../src/components/forum-post-card.tsx) · [forum-draft](../tests/forum-draft.test.tsx) · [forum-edit](../tests/forum-edit.test.tsx) |
| P44 | Inspect the initial chunk and deferred module. Check named controls, locale sorting, preview, printing and return of focus to the trigger. | [page](../src/app/profile/page.tsx) · [report tests](../tests/profile-report.test.tsx) · [feedback-recovery](../tests/e2e/feedback-recovery.spec.ts) |
| P45 | Verify the history subscription stops on generation, ignores delayed snapshots and restarts on a fresh selection. Compare captured totals, checklist and print data. | [listener lifecycle](../tests/history-pagination.test.tsx) · [report tests](../tests/profile-report.test.tsx) |
| P46 | Replace the user object while keeping the UID. Verify one active subscription and one pending write per day across effect replay, then change accounts. | [activity tests](../tests/user-activity.test.tsx) · [calendar](../tests/activity-calendar.test.tsx) |
| P47 | Count reads on unrelated storage events and local writes. Verify same-user synchronization, removal, clear and account switching. | [Roadmap hook](../tests/roadmap-checks.test.tsx) |
| P48 | Render the chart again with identical inputs, then change the language and the data. Verify that only the latter renders repeat chart work. | [Chart regression](../tests/dashboard-roadmap.test.tsx) |
| P49 | Replace the Auth user object without changing its UID. Verify that a new owner replaces only the pending deletion listener. | [Forum subscriptions](../tests/forum-draft.test.tsx) |

## VALIDATION GAPS

| ID | Verification condition | Evidence or inspection target |
|---|---|---|
| V01 | Exercise the WebKit transport choice and a persisted learning session. | [firestore-transport](../tests/firestore-transport.test.ts) · [app](../tests/e2e/app.spec.ts) |
| V02 | **Repeatable checks.** Exercise quiz persistence and report generation in desktop and touch layouts. Test camera denial, startup failure and cleanup. *See V10 for device acceptance.* | [minimum](../tests/browser-floors/minimum.spec.ts) · [camera](../tests/camera.test.tsx) |
| V03 | Separate local headers and build identity from deployed infrastructure evidence. | [production-smoke.mjs](../scripts/production-smoke.mjs) · [VALIDATION.md](../docs/VALIDATION.md) |
| V04 | Compare registry results with the release policy and fail on active blocking advisories. | [dependency-audit](../tests/dependency-audit.test.ts) · [dependency-audit.mjs](../scripts/dependency-audit.mjs) |
| V05 | Compare paired cold and warm samples under matching dependency and browser identities. | [performance-comparison.mjs](../scripts/performance-comparison.mjs) |
| V06 | Build with local fonts and verify that guest bootstrap needs no remote font fetch. | [build-demo.mjs](../scripts/build-demo.mjs) |
| V07 | **Measurement limits.** Distinguish a measured zero from missing evidence. Check N/A without evidence, limited evidence from one to seven items and unchanged scores across sample sizes. *These checks do not measure predictive accuracy.* | [skill evidence](../tests/ai-flows.test.ts) · [VALIDATION.md](../docs/VALIDATION.md) · [stats-utils](../tests/stats-utils.test.ts) |
| V08 | **Restore integrity.** Verify provider IDs, custom claims, history ownership and deletion exclusions. Check interrupted deletion checkpoints separately. *See V09 for recovery time.* | [recovery fixture](../scripts/restore-recovery.ts) · [account-jobs](../tests/integration/account-jobs.test.ts) |
| V11 | Load 50 then 100 seeded posts, verify owner likes and math, record separate wall times and DOM counts, then remove the fixtures. | [Populated Forum](../tests/performance/populated.spec.ts) · [measurement scope](VALIDATION.md#local-release-checks) |
| V12 | Require the full workflow on every trigger. Reject missing browser engines, duplicate E2E modes and a browser-floor override. Check coverage, all three print engines, both restore checks and the dependency audit. | [Workflow](../.github/workflows/ci.yml) · [workflow contract](../scripts/pr-validation.mjs) · [regression tests](../tests/maintenance.test.ts) |
| V13 | Run each language and theme combination independently in every project. Check the rendered preferences, all nine page states and transient reader timeouts. | [Platform accessibility](../tests/e2e/platform-accessibility.spec.ts) |
| V14 | Switch the Quiz result to dark mode and wait for two consecutive frames without pending or running finite animations. Check all contrast targets including both retake buttons. | [Accessibility helper](../tests/e2e/accessibility.ts) and [theme regression](../tests/e2e/feedback-recovery.spec.ts) |
| V15 | Assign a unique email to each new demo identity. Verify the first-use prompt, user-specific profile and consent checks across browser projects sharing the same Emulator. | [Identity fixture](../tests/e2e/auth.ts) and [account controls](../tests/e2e/account-controls.spec.ts) |
| V16 | Pass optional usage with extra private fields, negative values and missing counts. Verify that only approved numeric fields reach the event and the answer remains unchanged. | [Adapter](../tests/openrouter.test.ts) · [event test](../tests/validation-cache.test.ts) |
| V17 | Reload a saved Arena attempt and then reload after a lost submission response. Release each dialog listener even if the first navigation skips its prompt. Verify a single stored attempt. | [Scoped reload](../tests/e2e/fixtures.ts) · [Arena replay](../tests/e2e/app.spec.ts) · [Draft recovery](../tests/e2e/draft-recovery.spec.ts) · [Playground](../tests/e2e/playground-recovery.spec.ts) |
| V18 | Require the scan directly after build and reject a synthetic B2 key in a browser chunk without logging the value. | [maintenance](../tests/maintenance.test.ts) · [credential-scan](../tests/credential-scan.test.ts) · [scanner](../scripts/scan-public-build.mjs) · [ci](../.github/workflows/ci.yml) |
| V19 | Check that historical runs are labelled separately, the release scan is linked from the development guide and evidence identifies its build and configuration. | [development guide](../README.md#development-and-validation) · [build evidence](VALIDATION.md#build-and-credential-boundary) |
| V20 | Compare route exports and protocol operations with the interface inventory. Verify that collection GET rejects listing AI generations with HTTP 405. | [Inventory](backend.json) · [Contract checks](../tests/maintenance.test.ts) · [Rejected read](../tests/ai-generation-route.test.ts) |
| V21 | Verify the current project's Forum avatar loads with empty alternative text in both themes and languages. Confirm that local photo URLs are discarded and external image requests remain blocked. | [Accessibility](../tests/e2e/platform-accessibility.spec.ts) · [Photo filtering](../tests/public-firestore-schema.test.ts) · [Network policy](../tests/e2e-network-policy.test.ts) |
| V22 | Verify that a paused transition cannot stall a scan, a new transition resets the two-frame wait and unsettled fonts or motion fail before axe starts. Repeat the Vietnamese light-theme Dashboard flow on mobile WebKit. | [Frame checks](../tests/accessibility-paint.test.ts) · [Scan helper](../tests/e2e/accessibility.ts) · [Browser flow](../tests/e2e/platform-accessibility.spec.ts) |
| V09 | **Recovery time.** Reject reuse of the partial target with `APP-RESTORE-TARGET`. Measure from interruption through verified recovery on a fresh target. *The four-hour objective still needs a staging-scale run.* | [timing and exclusions](VALIDATION.md#v09-recovery-time) · [restore-recovery.ts](../scripts/restore-recovery.ts) · [account-jobs](../tests/integration/account-jobs.test.ts) |
| V10 | **Native browsers.** Record sign-in, quiz persistence, report printing and physical camera release for each outstanding browser and device pair. Check Safari, Chrome and Firefox individually on both iOS and iPadOS. *A touch viewport alone cannot verify a mobile release.* | [target versions](VALIDATION.md#optimized-build-and-browser-matrix) · [minimum](../tests/browser-floors/minimum.spec.ts) · [app](../tests/e2e/app.spec.ts) |
