# AUDIT REPORT

<strong>SHARK EMPTI · V2.2.0</strong>

This register covers **247 findings**. **245 are resolved and 2 remain open.**

See the [product release criteria](PRD.md#release-gates), [system architecture](ARCHITECTURE.md), the [application flow guide](FLOW.md), [technical documentation](TECHNICAL_DOCUMENTATION.md), [validation guide](VALIDATION.md), [verification matrix](VERIFICATION.md), [account operations](ACCOUNT_OPERATIONS.md) and [interface design guide](DESIGN.md) for implementation and verification guidance.

**Reading the register.** An **Open** row identifies a remaining defect or a decision that still needs evidence. A **Resolved** row records a defect or evidence gap that has been addressed. Use the same ID in the [verification matrix](VERIFICATION.md) to reproduce the check. *Resolution applies only to the scope of that finding.*

## FINDING-CODE LEGEND

| Code | Scope | Findings | Open |
|---|---|---:|---:|
| **M** | Major cross-system finding | 1 | 0 |
| **F** | Initial audit finding | 14 | 0 |
| **D** | Subsequent defect | 142 | 0 |
| **N** | Naming and readability | 4 | 0 |
| **S** | Structure and consistency | 15 | 0 |
| **P** | Performance opportunity | 49 | 0 |
| **V** | Validation gap | 22 | **2** |

## UNRESOLVED FINDINGS

| ID | Finding | Status | Last Updated |
|---|---|---|---|
| V09 | **Recovery after an interrupted Auth import** has not been timed at staging scale from interruption through fresh provisioning, reimport, deletion reconciliation and verification. The [four-hour recovery objective](ACCOUNT_OPERATIONS.md#backup-and-isolated-restore) remains *unverified under staging quotas* | Open | 17 December 2026 |
| V10 | **Browser compatibility** still requires [native verification](VALIDATION.md#v10-browser-and-device-coverage) for desktop Chrome, Safari on macOS, Chrome and Firefox on Android, and Safari, Chrome and Firefox on both iOS and iPadOS. Sign-in, saved quizzes, printing and camera release remain unconfirmed across these targets | Open | 17 December 2026 |

## RESOLVED FINDINGS

| ID | Finding | Status | Last Updated |
|---|---|---|---|
| M01 | A single multi-model fallback chain could outlast the client deadline and hide the terminal failure | Resolved | 18 November 2026 |
| F01 | **AI requests** could reach the provider without authenticated admission or a transactional per-user quota | Resolved | 18 November 2026 |
| F02 | **Firestore owner writes** admitted malformed learning records and profile fields with invalid types or lengths | Resolved | 18 November 2026 |
| F03 | Quiz completion could discard history when optional values were undefined or navigation preceded write acknowledgement | Resolved | 18 November 2026 |
| F04 | Topic names matching JavaScript prototype keys could corrupt aggregated learning statistics | Resolved | 18 November 2026 |
| F05 | **Skill averages** included attempts without a measurement in the denominator, lowering the reported score by treating missing data as measured zeroes | Resolved | 18 November 2026 |
| F06 | AI output validation admitted questions with inconsistent options, incorrect counts or out-of-range feedback scores | Resolved | 18 November 2026 |
| F07 | Repeated Forum submissions could publish twice and clear the draft before the server acknowledged the write | Resolved | 18 November 2026 |
| F08 | Reviewing one Arena attempt could trigger duplicate AI feedback before server grading completed | Resolved | 18 November 2026 |
| F09 | Arena could start work before sign-in and retry with a new identifier after an account change | Resolved | 18 November 2026 |
| F10 | **Roadmap checklist progress** could attach to a different task after translation or reordering | Resolved | 18 November 2026 |
| F11 | Failed or cancelled Focus Shield sessions could retain camera tracks, model resources and video callbacks | Resolved | 18 November 2026 |
| F12 | Arena error handling discarded recoverable diagnostic codes or exposed raw provider errors to learners | Resolved | 18 November 2026 |
| F13 | Missing Vietnamese translations and accessible control names made identified actions difficult to recognize | Resolved | 18 November 2026 |
| F14 | **Clipboard controls** reported success when access was unavailable or the write was denied | Resolved | 18 November 2026 |
| D01 | **Deliberate Arena retakes** reused the previous submission identifier and could be mistaken for network retries | Resolved | 18 November 2026 |
| D02 | Redundant escape replacement corrupted stored LaTeX before KaTeX rendered mathematical expressions | Resolved | 18 November 2026 |
| D03 | **Profile biography** edits could be replaced by an older snapshot while the learner was typing or after a failed save, losing the unsaved text | Resolved | 18 November 2026 |
| D04 | Report labels could toggle a checkbox twice, unavailable sessions could inflate the selected count and live history updates could change a generated report before printing | Resolved | 19 November 2026 |
| D05 | **Quiz setup** could apply a late validation result after the learner changed the language or settings, starting a quiz with the previous configuration | Resolved | 18 November 2026 |
| D06 | **Forum edit dialogs** closed before write acknowledgement and discarded drafts after a failed save | Resolved | 18 November 2026 |
| D07 | Removing a Forum post could leave readable comments and no reliable way to resume interrupted cleanup | Resolved | 18 November 2026 |
| D08 | The Arena review’s Ask Guru control failed to open the chatbot with the completed attempt’s context | Resolved | 18 November 2026 |
| D09 | **Profile reports** could clip content across printed pages and omit the tables needed to read chart values without relying on graphics | Resolved | 18 November 2026 |
| D10 | Error notifications could repeat the public error code and display English copy in Vietnamese mode | Resolved | 18 November 2026 |
| D11 | Invalid responsive utility classes generated no CSS and left intended layout changes inactive | Resolved | 18 November 2026 |
| D12 | Early interaction could lose the guest age confirmation or the first Focus Shield activation during hydration, and unnamed controls or incomplete keyboard handling impaired access | Resolved | 19 November 2026 |
| D13 | OpenRouter’s health check could report model availability without authenticating the configured API key | Resolved | 18 November 2026 |
| D14 | Typing a Forum draft before authentication restoration completed could discard the learner’s input | Resolved | 18 November 2026 |
| D15 | Client-supplied Arena durations allowed leaderboard timing to diverge from the recorded server start | Resolved | 18 November 2026 |
| D16 | Ranking only ten Arena attempts before applying the duration tie-break could exclude a faster equal-score attempt | Resolved | 18 November 2026 |
| D17 | English Arena bonus text misstated eligibility for the first non-author completion and its reward | Resolved | 18 November 2026 |
| D18 | Concurrent activity writes could overwrite another day’s entry instead of updating the affected date | Resolved | 18 November 2026 |
| D19 | AI finalization and API errors lacked stage-specific diagnostics and incident identifiers for tracing failures | Resolved | 18 November 2026 |
| D20 | Public pages lacked consistent discovery metadata and private or user-generated routes lacked explicit indexing rules | Resolved | 18 November 2026 |
| D21 | Unknown routes lacked accessible recovery navigation and consistent handling for nested missing pages | Resolved | 18 November 2026 |
| D22 | **Profile avatars** lacked a localized accessible name for the photo and initials fallback, leaving screen readers without a consistent description in the owner and lookup views | Resolved | 27 December 2026 |
| D23 | Looking up a known profile identifier could expose private email and unrecognized legacy fields | Resolved | 18 November 2026 |
| D24 | Public Arena answer keys and repeat reward claims undermined server grading and one-time eligibility | Resolved | 18 November 2026 |
| D25 | Deleting a profile could remove protected coin state while leaving private descendants or active AI requests behind | Resolved | 18 November 2026 |
| D26 | Setup, runtime and stored Arena configuration applied different limits to quiz duration and question counts | Resolved | 18 November 2026 |
| D27 | Recovered AI feedback could disappear from the original learning record or regenerate after a failed save | Resolved | 18 November 2026 |
| D28 | Unlabelled controls, incomplete page semantics and low-contrast text, including the empty academic report and selected-session count, impaired accessible navigation | Resolved | 19 November 2026 |
| D29 | Failed or stalled Firestore subscriptions could appear as empty lists without an actionable retry | Resolved | 18 November 2026 |
| D30 | Authenticated views could open before profile initialization completed and lacked recovery after bootstrap failure | Resolved | 18 November 2026 |
| D31 | Leaving Quiz, Practice, Flashcards or Arena could discard unfinished progress before the learner resumed it | Resolved | 18 November 2026 |
| D32 | Four locked `picomatch` installations were flagged by high-severity advisory `GHSA-fc5q-39xc-vjpf`, which the GitHub Advisory Database subsequently withdrew | Resolved | 19 November 2026 |
| D33 | **Practice grading** could reject equivalent answers when their text differed. The current [numeric contract](TECHNICAL_DOCUMENTATION.md#short-answers) treats `0.5` and `0,5` as equal | Resolved | 18 November 2026 |
| D34 | Authentication controls and expanded chat panels could overflow mobile viewports, and the academic report dialog clipped its Generate button at a width of 320 CSS pixels | Resolved | 19 November 2026 |
| D35 | Production browser tests could run against a stale build or one compiled with the wrong Firebase configuration | Resolved | 18 November 2026 |
| D36 | **Scheduled cleanup** could delete a quota or budget record renewed after the expiry query selected it | Resolved | 18 November 2026 |
| D37 | **Expired AI generations** could still be read, claimed, cancelled or finalized before scheduled cleanup ran | Resolved | 18 November 2026 |
| D38 | Missing Firebase Web settings and malformed Admin credentials were detected too late for reliable diagnosis | Resolved | 18 November 2026 |
| D39 | Ordinary authenticated API requests could accept revoked sessions after Firebase credentials had been invalidated | Resolved | 18 November 2026 |
| D40 | Equivalent request bodies with reordered nested fields produced different idempotency receipt fingerprints | Resolved | 18 November 2026 |
| D41 | Public Forum reaction lists and Arena rankings exposed member identifiers beyond the intended public attribution | Resolved | 18 November 2026 |
| D42 | Recursive Forum comment cleanup could continue outside write guards after a post was hidden | Resolved | 18 November 2026 |
| D43 | Expired backup jobs consumed scheduler slots and reserved retry credits before the worker rejected them, delaying redispatch of pending account deletions | Resolved | 19 November 2026 |
| D44 | A deletion accepted after the initial restore inventory could leave an identity, private descendants or stale public contributions on the target at cutover | Resolved | 19 November 2026 |
| D45 | Moderator identifiers on report decisions could enter another member’s export and survive deletion or backup restoration | Resolved | 20 November 2026 |
| D46 | Failed account deletion could stall at a large private inventory, keep the write lock without an owner retry, and show unavailable recovery actions to receipt-only readers | Resolved | 20 November 2026 |
| D47 | **Quick Notes and Dashboard** allowed an empty editor to overwrite existing notes before the owner’s first confirmed Firestore snapshot | Resolved | 20 November 2026 |
| D48 | Legacy Arena migration could write the exam, private answer key and backup during an active backup barrier or author deletion | Resolved | 20 November 2026 |
| D49 | Personal quiz timing included AI question generation and could expire before the learner received the full answering period | Resolved | 20 November 2026 |
| D50 | **Short answers** in Quiz, Arena and Practice could exceed the length accepted by draft recovery, grading and storage, leaving an answer visible in the editor that could not be saved | Resolved | 20 November 2026 |
| D51 | Short-answer grading accepted invalid confidence and oversized AI feedback, and restoring that feedback from legacy Quiz drafts could prevent a history save | Resolved | 20 November 2026 |
| D52 | Arena lost the submitted answers and review recovery path when the tab reloaded after a committed submission with a lost response | Resolved | 20 November 2026 |
| D53 | Playground topic and count changes during academic validation could associate generated practice questions or flashcards with different settings | Resolved | 20 November 2026 |
| D54 | Duplicate moderation reports could restore another report’s hidden content or leave a hidden queue entry without a recoverable decision | Resolved | 20 November 2026 |
| D55 | **Shark Guru** sent unbounded quiz and conversation history, causing later valid questions to exceed the AI generation input limit | Resolved | 20 November 2026 |
| D56 | Concurrent Dashboard and Quick Notes editors could save different drafts based on the same Firestore note and silently overwrite the first committed edit because writes did not check the draft revision | Resolved | 20 November 2026 |
| D57 | Closing Quick Notes kept its unsaved dirty draft, so reopening after a Dashboard or another tab saved newer text could display and resubmit the obsolete draft | Resolved | 20 November 2026 |
| D58 | **Shark Guru** discarded successful exchanges from session history when fitting the quiz and chat byte budgets, so later explicit quotations could no longer recover an omitted exchange even when it would fit in place of a selected pair | Resolved | 20 November 2026 |
| D59 | Recovering missing feedback replaced the personal quiz result object, clearing Shark Guru’s completed exchanges and cancelling a pending reply even though the learner was reviewing the same attempt | Resolved | 20 November 2026 |
| D60 | Starting another personal quiz retained the previous Shark Guru transcript and unsent text after its request history was cleared, so learners saw exchanges the coach could no longer recall | Resolved | 20 November 2026 |
| D61 | **Application pages** lacked CSP directives for default resources, scripts and connections, so the browser imposed no application-defined source restrictions on script execution or outbound fetches | Resolved | 21 November 2026 |
| D62 | **Quiz feedback** supplied totals without linking mistakes to questions, so Dashboard and Shark Guru could disagree about an answered miss | Resolved | 19 December 2026 |
| D63 | **Question generation** accepted oversized labels or the wrong fixed difficulty, causing save failures or a mismatch with Setup | Resolved | 19 December 2026 |
| D64 | **Learning writes** could accept a choice outside its options or a verdict inconsistent with the key, distorting saved accuracy | Resolved | 19 December 2026 |
| D65 | **Skill analysis** could attach strengths and weaknesses to an attempt with fewer than eight answers, overstating the available evidence | Resolved | 19 December 2026 |
| D66 | **Flashcards** lost the retry identity of an unacknowledged archive on reload, leaving the deck unsaved or requiring another generation | Resolved | 19 December 2026 |
| D67 | **Playground** could offer no usable topic when history lacked analysis or a translated label, preventing study from a completed attempt | Resolved | 19 December 2026 |
| D68 | **Dashboard insights** could keep older entries while discarding recent evidence when repeated labels filled the display limits | Resolved | 19 December 2026 |
| D69 | **Arena requests** could remain pending indefinitely when a listener, token refresh or response body stalled, preventing retry | Resolved | 19 December 2026 |
| D70 | **Arena recovery** shared progress keys across exams and relied on device time, risking lost progress or an incorrect remaining time after resumption | Resolved | 19 December 2026 |
| D71 | **Backup interruption** could leave writes blocked after a worker failure or quota rejection made the current consistency window unusable | Resolved | 19 December 2026 |
| D72 | **Forum search** treated equivalent Vietnamese input differently and could imply that no posts matched before later pages were loaded | Resolved | 19 December 2026 |
| D73 | **Privacy disclosures** described individual reactions and attempts as public, overstating the details visible in counts and rankings | Resolved | 19 December 2026 |
| D74 | **Arena submission** allowed unlisted choices yet rejected valid multilingual answers when their combined UTF-8 payload exceeded the former byte limit, preventing completion of some large exams | Resolved | 20 December 2026 |
| D75 | **Quiz completion** could exceed the history size limit when feedback accompanied a large attempt, preventing the learner from saving otherwise valid answers | Resolved | 20 December 2026 |
| D76 | **Arena expiry** sent the same value for a skipped question and a selected minus sign, allowing an unanswered item to earn credit when `-` was the correct option | Resolved | 20 December 2026 |
| D77 | **Quiz and Practice** compared option labels literally when highlighting answers, so differences in case or surrounding whitespace could hide the correct choice after grading | Resolved | 20 December 2026 |
| D78 | **Flashcards** tracked a translated label as the selection, leaving no visible choice and sending the old label to generation after a language change | Resolved | 20 December 2026 |
| D79 | **Short Answer** accepted `-0` and other spellings of zero as final values, and an older Quiz checkpoint could offer to resubmit an invalid answer after reload | Resolved | 21 December 2026 |
| D80 | **Percentage scoring** rounded 23 correct answers out of 40 to 57% in the client and Arena while the Practice V2 API required 58%, blocking completion and understating the score | Resolved | 21 December 2026 |
| D81 | **Dashboard history** tracked the expanded attempt by list position, so a live insertion or removal could expose the details of another attempt under the selection | Resolved | 21 December 2026 |
| D82 | **Draft recovery** discarded a whole Quiz or Practice session when one previously accepted answer represented zero as `-0`, `00` or a decimal, losing unrelated progress. | Resolved | 21 December 2026 |
| D83 | **Arena V2 keys** rejected older four-slot zero spellings, blocking published exams and risking a different session fingerprint after normalization. | Resolved | 21 December 2026 |
| D84 | **Practice retries** could conflict after a lost acknowledgement because compact answers and earlier full answers produced different creation fingerprints. | Resolved | 21 December 2026 |
| D85 | **Learning writes** accepted fixed settings that disagreed with the questions and incomplete feedback that could give Dashboard and Shark Guru different accounts of a mistake. | Resolved | 21 December 2026 |
| D86 | **Timed Arena exams** reused a spent ranking clock for new practice requests after an abandoned attempt, causing immediate completion until session expiry. | Resolved | 21 December 2026 |
| D87 | **Dashboard review and numeric entry** used low-contrast answer colours in dark mode and shifted the submit button while a learner typed a negative decimal. | Resolved | 21 December 2026 |
| D88 | **Moderation restore** could return a deleted author or reaction to a live post after the account worker had scanned public content but before it reached the hidden archive | Resolved | 21 December 2026 |
| D89 | **Development HTML parsing** used `parse5` 8.0.1, affected by [GHSA-wp8c-jm64-5g84](https://github.com/advisories/GHSA-wp8c-jm64-5g84). The high-severity finding blocked CI under the existing dependency policy | Resolved | 22 December 2026 |
| D90 | **Forum controls** could move between pointer press and release when a reaction notice appeared or cleared, preventing the post composer from opening | Resolved | 22 December 2026 |
| D91 | **Locked dependencies** included `es-toolkit` 1.52.0 and `hono` 4.13.19. The [high-severity advisory](https://github.com/advisories/GHSA-mc5p-3gj7-h877) blocked CI and the [low-severity advisory](https://github.com/advisories/GHSA-fchq-xxfc-3c5m) affected development tooling | Resolved | 23 December 2026 |
| D92 | **Load more** cleared all loaded rows and discarded the continuation cursor on a timeout or temporary Firestore outage, forcing the learner to repeat earlier reads. | Resolved | 27 December 2026 |
| D93 | **Moderation restore** could republish an archived identity after the active deletion lock had been replaced by a tombstone or only the deletion journal remained. | Resolved | 28 December 2026 |
| D94 | **Community and profile avatars** accepted arbitrary remote image URLs from account data, allowing a third party to observe visits to pages displaying those images. | Resolved | 28 December 2026 |
| D95 | **Public profile writes** bypassed server consent checks and request budgets, allowing repeated direct Firestore updates to consume shared quota. | Resolved | 28 December 2026 |
| D96 | **Protected Firestore access** trusted the token UID alone, allowing a previously issued token to bypass server session blocks until token expiry. | Resolved | 28 December 2026 |
| D97 | **Production HTML checks** could miss mixed-case script tags or accept a different attribute containing the expected nonce, masking a broken script policy. | Resolved | 28 December 2026 |
| D98 | **Choice grading** folded case and could accept a different scientific symbol or identifier as correct. | Resolved | 28 December 2026 |
| D99 | **Unobserved skills** could contribute a numeric placeholder to a learner’s average despite the absence of an answered item. | Resolved | 28 December 2026 |
| D100 | **Skill estimates** were lowered for small samples and repeated questions could overstate the available evidence across attempts. | Resolved | 28 December 2026 |
| D101 | **Feedback validation** trusted skill counts without confirming which answered items supported them. | Resolved | 28 December 2026 |
| D102 | **Practice history** could reuse a missed question after consecutive successful corrections. | Resolved | 28 December 2026 |
| D103 | **Practice selection** could fill all slots with the first similar misses and omit recurring errors later in a quiz. | Resolved | 28 December 2026 |
| D104 | **Practice requests** lost subject and grade when topics shared a display name, leaving validation and generation ambiguous. | Resolved | 28 December 2026 |
| D105 | **Practice context** excluded long items under per-field limits even when a complete example fit the request budget. | Resolved | 28 December 2026 |
| D106 | **Dashboard insights** merged conflicting strength and weakness statements across assessments of the same topic. | Resolved | 28 December 2026 |
| D107 | **Study priorities** favored tiny samples and hid topics without AI recommendations despite recorded errors. | Resolved | 28 December 2026 |
| D108 | **Error summaries** could select one tied category by declaration order and treat an unknown cause like a classified error. | Resolved | 28 December 2026 |
| D109 | **Exact arithmetic questions** could pass validation with an incorrect key or two numerically correct options in a direct calculation. | Resolved | 28 December 2026 |
| D110 | **Firestore pagination** accepted partial cached results as confirmed pages and could hide older records after a network interruption. | Resolved | 28 December 2026 |
| D111 | **Arena review** kept feedback inside the result panel, leaving Shark Guru without the skill evidence and classifications visible to the learner. | Resolved | 28 December 2026 |
| D112 | **Deletion batching** treated the worker’s own inventory entry as a mutation and relied on empty synthetic phases to estimate deliveries for active accounts. | Resolved | 28 December 2026 |
| D113 | **Provider cooldown** blocked reusable academic decisions even after the learner met access requirements. | Resolved | 28 December 2026 |
| D114 | **AI telemetry** could record several provider failures for one transport failure or one shared validation request. | Resolved | 28 December 2026 |
| D115 | **Report selection** silently reduced the requested set when loaded pages changed before preview. | Resolved | 28 December 2026 |
| D116 | **Arena rankings** showed an empty result while the leaderboard was still waiting for its first confirmed snapshot. | Resolved | 28 December 2026 |
| D117 | **Shark Guru** copied and mounted the entire visible conversation on new messages, increasing rendering work in long sessions. | Resolved | 28 December 2026 |
| D118 | **Activity Calendar** relied on pointer hover and color for day status, preventing keyboard and screen reader access to individual dates. | Resolved | 28 December 2026 |
| D119 | **Reload verification** accepted unexpected browser dialogs, hiding application regressions during navigation. | Resolved | 28 December 2026 |
| D120 | **Toast delivery** could miss a notification published between the initial render and subscription, leaving the user without feedback. | Resolved | 28 December 2026 |
| D121 | **Toast accessibility** left the close button unnamed and announced the notification region in English even when the user selected Vietnamese. | Resolved | 28 December 2026 |
| D122 | **AI quota** charged a reserved attempt when the circuit breaker opened before dispatch, consuming both user and global capacity without a provider call. | Resolved | 29 December 2026 |
| D123 | **Shark Guru** sent full-quiz evidence indices with a shortened question array, making it possible to attribute observations to different questions. | Resolved | 29 December 2026 |
| D124 | **AI telemetry** omitted terminal failure events when status or claim recovered the last expired lease, undercounting failed generations. | Resolved | 29 December 2026 |
| D125 | **Conversation paging** could repeat most of the preceding page when a late answer arrived while the learner was reading older messages. | Resolved | 29 December 2026 |
| D126 | **Personal quiz results** could automatically start another paid generation after feedback failed during submission. | Resolved | 29 December 2026 |
| D127 | **History pagination** could discard loaded pages on an unchanged first snapshot containing a valid legacy UTC string. | Resolved | 29 December 2026 |
| D128 | **Report preview and printing** displayed an empty history message for selected attempts with no AI comments. | Resolved | 29 December 2026 |
| D129 | **Ask Shark Guru** silently dropped a question opened from feedback during another response. | Resolved | 29 December 2026 |
| D130 | **Generation replay** could return an earlier error alongside the successful result of a later attempt. | Resolved | 29 December 2026 |
| D131 | **Account exports** allowed a valid but old sign-in to retrieve a private part or legacy data page after the recent authentication window. | Resolved | 29 December 2026 |
| D132 | **Ready export controls** remained available after the job expired in a long-lived tab, leading to futile downloads or unnecessary reauthentication. | Resolved | 30 December 2026 |
| D133 | **Export downloads** used a different part number from the v1 manifest and lost the manifest label when resuming after sign-in. | Resolved | 30 December 2026 |
| D134 | **Forum and Profile forms** lacked programmatic associations between visible labels and fields, making filled inputs and subject controls difficult to identify. | Resolved | 30 December 2026 |
| D135 | **Firestore document readers** could retain stale data after a terminal listener error or briefly expose a prior database snapshot for an unchanged path. | Resolved | 30 December 2026 |
| D136 | **Development dependencies** included [minimatch 11.0.13](https://github.com/advisories/GHSA-p9q2-3w37-w9wr), which could consume excessive CPU compiling some patterns, and [tar 8.1.9](https://github.com/advisories/GHSA-q375-c72j-q2hj), which could emit drive-prefixed archive entries for certain Windows filenames. | Resolved | 30 December 2026 |
| D137 | **Paged Firestore queries** could restore rows from a late first-page callback after a listener error or a denied continuation, hiding the failure before the learner retried. | Resolved | 30 December 2026 |
| D138 | **Notes** could appear writable during session renewal or accept late data after a listener failed, leaving editing controls out of sync with the confirmed note revision. | Resolved | 30 December 2026 |
| D139 | **Roadmap progress** treated an unreadable or malformed account entry as an empty checklist. A subsequent toggle could overwrite earlier progress without warning. | Resolved | 30 December 2026 |
| D140 | **Clipboard feedback** on results, Dashboard, Quick Notes and Profile could clear a newer confirmation early or display a stale notification after the view closed. | Resolved | 30 December 2026 |
| D141 | **Keyboard actions** could submit a Shark Guru question or Profile search while confirming composed text, or toggle a roadmap task repeatedly when holding Space. | Resolved | 30 December 2026 |
| D142 | **Locked dependencies** included [js-yaml 4.3.2](https://github.com/advisories/GHSA-2xrw-5p2q-h55j) and ws 8.23.3 with [decompression](https://github.com/advisories/GHSA-8862-65x6-997w) and [frame parsing](https://github.com/advisories/GHSA-25qv-j4h4-x525) advisories that blocked validation. Four additional advisories affected file selection and exclusions in glob 14.0.6. | Resolved | 1 January 2027 |
| N01 | Inconsistent domain and file names made related modules harder to identify across features | Resolved | 18 November 2026 |
| N02 | Shared types blurred the distinction between draft sessions, validated configurations and persisted operations | Resolved | 18 November 2026 |
| N03 | Duplicated domain logic and insufficient unused-code checks obscured active implementation paths | Resolved | 18 November 2026 |
| N04 | **Repository inventory** contained two identical favicon files and unused exports, obscuring the active asset and helper implementations. | Resolved | 21 December 2026 |
| S01 | Learning views combined state transitions, persistence, rendering, camera ownership and reporting responsibilities | Resolved | 18 November 2026 |
| S02 | Diverging error, schema, time and preference helpers applied different semantics to equivalent operations | Resolved | 18 November 2026 |
| S03 | Overlapping state ownership in learning views and reducers made transitions and callback behavior inconsistent | Resolved | 18 November 2026 |
| S04 | Inconsistent asynchronous completion handling left render failures and request failures without appropriate recovery | Resolved | 18 November 2026 |
| S05 | Learners lacked discoverable service information, explicit consent and self-service account export or deletion controls | Resolved | 18 November 2026 |
| S06 | Community writes lacked admission budgets and moderation queues could hide open reports behind resolved work | Resolved | 18 November 2026 |
| S07 | Mutable CI action tags and undocumented runner requirements made workflow dependencies difficult to reproduce | Resolved | 18 November 2026 |
| S08 | **Interface labels** used sizes as small as six pixels, making navigation and review text difficult to read on narrow screens | Resolved | 19 December 2026 |
| S09 | **Restore validation** omitted interrupted imports from the CI restore gate, allowing regressions to escape the narrower export and import drill | Resolved | 19 December 2026 |
| S10 | **Dependency reports** could outlive changes to the lockfile or policy without a local maintenance warning, making obsolete evidence easy to reuse | Resolved | 19 December 2026 |
| S11 | **Community requests** used separate cancellation paths, so a stalled response body could outlive the deadline for Forum and learning writes. | Resolved | 21 December 2026 |
| S12 | **Module boundaries** relied on manual review, allowing initialization cycles and transitive client imports of server-only modules to escape repository checks | Resolved | 22 December 2026 |
| S13 | **AI request dispatch** erased the link between operation names, schema types and prompt builders. Mismatched registrations could compile and valid inputs were parsed twice while building a request | Resolved | 22 December 2026 |
| S14 | **Job key rotation** could make retained artifacts unreadable and issue a different receipt on a deletion retry when the shared key changed | Resolved | 22 December 2026 |
| S15 | **Dependency installation** had no version-specific lifecycle decisions for packages with installation scripts, leaving new scripts undetected by repository checks | Resolved | 22 December 2026 |
| P01 | Unbounded Firestore reads and client-side processing loaded excessive data for lists and learning history | Resolved | 18 November 2026 |
| P02 | Frequent countdown updates repeatedly parsed and rendered unchanged KaTeX expressions | Resolved | 18 November 2026 |
| P03 | AI coaching requests sent duplicate conversation history alongside the current review context | Resolved | 18 November 2026 |
| P04 | **Idempotency receipts** accumulated without an expiry window or a bounded scheduled cleanup | Resolved | 18 November 2026 |
| P05 | Eager loading of learning views, KaTeX and TensorFlow increased initial JavaScript transfer on unrelated routes | Resolved | 18 November 2026 |
| P06 | Shared quota documents, reaction counters, worker leases and storage inventory constrained concurrent operations | Resolved | 18 November 2026 |
| P07 | Timestamp migration opened one sequential Firestore transaction per convertible record instead of processing bounded batches | Resolved | 18 November 2026 |
| P08 | Guest login and registration downloaded the Firestore transport and learner consent code on arrival before a visitor initiated sign-in | Resolved | 19 November 2026 |
| P09 | Opening Profile fetched both history pages before report selection, while Setup competed with interactive controls for the same learning-history reads | Resolved | 19 November 2026 |
| P10 | Sorting Forum posts or comments recreated owner reaction listeners and briefly cleared confirmed likes even when the visible target IDs stayed the same | Resolved | 19 November 2026 |
| P11 | Focus Shield polled video readiness on every animation frame between 800 ms inference samples while the camera preview was playing | Resolved | 19 November 2026 |
| P12 | Legacy learning dates in the configured Firestore project prevented a single chronological query from paging all records in order until conversion preserved and verified every original instant | Resolved | 19 November 2026 |
| P13 | **Feedback requests** repeated unnecessary fields and could exceed the input budget on long multilingual quizzes, leaving a completed attempt without analysis | Resolved | 19 December 2026 |
| P14 | **Practice records and drafts** duplicated full questions in each answer, consuming storage and risking rejection of a valid session | Resolved | 19 December 2026 |
| P15 | **Backup traversal** spent separate checkpoints on small collections and retained consumed paths, increasing queue pressure and exhausting inventory capacity | Resolved | 19 December 2026 |
| P16 | **Dashboard dialogs** built every history row and error card on unrelated renders, increasing work while both dialogs were closed. | Resolved | 21 December 2026 |
| P17 | **Dashboard review** rebuilt date formatters per answer and independently sorted the same sessions across views, amplifying work on long histories. | Resolved | 21 December 2026 |
| P18 | **Forum filtering** normalized every title and post body on each keystroke, making accent-insensitive searches increasingly expensive on later pages. | Resolved | 21 December 2026 |
| P19 | **Quiz feedback and local drafts** repeatedly serialized or copied unchanged large fields during clipping, typing and card flips, delaying interaction. | Resolved | 21 December 2026 |
| P20 | **Backup reads** fetched the entire pending inventory again when a part filled, multiplying document reads during the bounded maintenance window. | Resolved | 21 December 2026 |
| P21 | **Initial route layout** reserved too little vertical space while loading Forum and Arena, allowing the footer to displace visible content. | Resolved | 21 December 2026 |
| P22 | **Forum and Arena first paint** could show the page fallback while optional widgets were loading, delaying the main heading on cold visits. | Resolved | 21 December 2026 |
| P23 | **Forum search** normalized every loaded post when the list changed, adding work to ordinary browsing and reprocessing earlier pages during pagination. | Resolved | 21 December 2026 |
| P24 | **Forum and Arena pagination** unmounted cards during continuation reads and discarded loaded pages on content edits even when ordered document IDs and sort keys were unchanged | Resolved | 21 December 2026 |
| P25 | **Forum reactions** rebuilt all owner subscriptions and recalculated every target hash when another page was appended | Resolved | 21 December 2026 |
| P26 | **Account deletion** reread and rewrote unrelated moderation archives and legacy Arena backups because nested identities had no searchable index | Resolved | 21 December 2026 |
| P27 | **Hourly retention** allowed a single collection to consume the entire 100-record allowance and exposed no per-collection evidence of remaining expired records | Resolved | 21 December 2026 |
| P28 | **Traffic and AI admission** lacked transaction timing, callback retry counts and terminal abort classification for requests sharing global quota documents | Resolved | 21 December 2026 |
| P29 | **Quiz timing** updated the full question view every second, repeating parent work even when the question and answer stayed unchanged | Resolved | 22 December 2026 |
| P30 | **Math rendering** repeated the same KaTeX conversion for each occurrence of an identical formula within one text block | Resolved | 22 December 2026 |
| P31 | **AI admission** read consent, account locks and maintenance twice before charging each create and attempt request, adding two transactions to a successful generation. | Resolved | 27 December 2026 |
| P32 | **Account deletion** requeued after every two steps even when each phase found no records, wasting delivery credits for small inventories. | Resolved | 27 December 2026 |
| P33 | **History** discarded loaded pages on a content-only first-page update, forcing Dashboard and report readers to fetch the same older sessions again. | Resolved | 27 December 2026 |
| P34 | **Arena Details** kept public and owner ranking listeners active during a challenge and its result, reading updates for hidden controls. | Resolved | 27 December 2026 |
| P35 | **Academic validation** dispatched equivalent concurrent requests and repeated positive checks for the same learner, even when a verified decision contained no free text. | Resolved | 27 December 2026 |
| P36 | **Shark Guru** reconstructed the same quiz projection on every turn and placed stable evidence after changing chat history, limiting prefix reuse. | Resolved | 27 December 2026 |
| P37 | **Toast updates** rerendered components that only sent notifications and retained removal timers after replacement, triggering redundant updates for up to 1,000 seconds. | Resolved | 28 December 2026 |
| P38 | **Practice evidence selection** repeatedly sorted the full candidate list and encoded examples again to fit up to three items, increasing work on long histories. | Resolved | 28 December 2026 |
| P39 | **Dashboard and report aggregation** collected recommendations beyond the five displayed per topic and repeatedly encoded the same topic for multiple questions within a skill. | Resolved | 28 December 2026 |
| P40 | **Firestore indexing** retained automatic indexes on large quiz and generation payloads that repository queries never filter or sort, increasing index work on writes. | Resolved | 29 December 2026 |
| P41 | **Setup** could read up to 50 history rows during idle time for learners who went directly to a quiz. | Resolved | 29 December 2026 |
| P42 | **Skill aggregation** repeatedly validated and encoded the same question when several skills cited it in one attempt. | Resolved | 29 December 2026 |
| P43 | **Forum composition** rerendered unchanged post cards and their mathematical content on each draft keystroke. | Resolved | 29 December 2026 |
| P44 | **Profile** included report selection, statistics and preview code on visits that never opened the reporting tools. | Resolved | 29 December 2026 |
| P45 | **Report preview** kept the history query active after capturing the selected sessions, processing live changes that could no longer affect the report. | Resolved | 30 December 2026 |
| P46 | **Activity tracking** reopened subscriptions when only the user object changed and could submit overlapping writes for the same learner and day. | Resolved | 30 December 2026 |
| P47 | **Roadmap synchronization** reread and parsed progress on unrelated storage events and after the writer had already applied a successful update. | Resolved | 30 December 2026 |
| P48 | **Dashboard charts** repeated layout and label work while the learner edited notes or toggled tasks without changing chart inputs. | Resolved | 30 December 2026 |
| P49 | **Forum deletion tracking** recreated the pending deletion query when the authentication layer supplied a new object for the same user, reopening a listener unnecessarily. | Resolved | 30 December 2026 |
| V01 | **WebKit coverage** omitted Firestore transport behavior during authentication and persisted learning flows | Resolved | 18 November 2026 |
| V02 | **Browser regression coverage** lacked a repeatable way to exercise desktop and touch layouts and check camera startup, permission denial and release. *Native device acceptance is tracked under V10* | Resolved | 18 November 2026 |
| V03 | Local checks did not distinguish verified build settings from hosted CI, deployed headers and Firestore index readiness | Resolved | 18 November 2026 |
| V04 | The `picomatch` advisory blocked the dependency release check until its withdrawal and a fresh registry inventory confirmed zero active advisories across the lockfile | Resolved | 19 November 2026 |
| V05 | Browser, query and build performance comparisons lacked matched conditions, sample counts and coverage boundaries | Resolved | 18 November 2026 |
| V06 | **Optimized production builds** required live Google Fonts access for the application’s Vietnamese and English typography | Resolved | 18 November 2026 |
| V07 | **Skill scores and Focus Shield estimates** lacked a clear explanation of uncertainty, so learners could interpret sparse observations as independently calibrated measurements | Resolved | 18 November 2026 |
| V08 | **Restore integrity** checks did not establish whether deleted users stayed excluded, retained users kept their provider identities or interrupted deletions resumed from the correct checkpoint. *Recovery time is tracked under V09* | Resolved | 18 November 2026 |
| V11 | **Browser performance reports** covered guest visits but lacked a reproducible authenticated workload for paginated Forum posts, mathematics and owner reactions | Resolved | 22 December 2026 |
| V12 | **Continuous integration** selected subsets by trigger and changed paths, so a successful push or pull request could omit recovery, integration or browser coverage | Resolved | 22 December 2026 |
| V13 | **Accessibility checks** shared a time budget across multiple language or theme combinations, allowing a slow mobile WebKit run to interrupt later page scans even after the language cases were separated. | Resolved | 30 December 2026 |
| V14 | **Quiz results on mobile WebKit** could fail the dark-mode contrast check when a child colour transition continued after its parent finished, leaving the retake buttons in an intermediate state during measurement | Resolved | 23 December 2026 |
| V15 | **Emulator sign-in** could reuse an email from an earlier test. A previously accepted account bypassed the consent prompt, causing a fresh-account test to time out before reaching the feature under review | Resolved | 23 December 2026 |
| V16 | **AI telemetry** omitted provider-reported cache reads, writes and cost, preventing per-operation comparison of observed usage and local validation reuse. | Resolved | 27 December 2026 |
| V17 | **Browser recovery tests** left a dialog handler registered when a reload skipped its prompt. Two handlers could then accept the next prompt and interrupt verification of a recovered Arena submission. | Resolved | 27 December 2026 |
| V18 | **Build validation** omitted the public artifact credential scan, allowing the workflow to succeed without checking the compiled browser package. | Resolved | 29 December 2026 |
| V19 | **Validation guidance** presented earlier test and artifact counts without a build identifier, making historical observations easy to mistake for release criteria. | Resolved | 30 December 2026 |
| V20 | **API documentation checks** validated the backend release identifier but did not detect missing or obsolete HTTP handlers and AI operation names in the interface inventory. | Resolved | 30 December 2026 |
| V21 | **Forum accessibility tests** supplied a local image URL that the avatar filter discarded, so the image assertion timed out in both languages and prevented the remaining page checks from running. | Resolved | 30 December 2026 |
| V22 | **Accessibility scans** waited indefinitely for individual animation completion promises. On mobile WebKit the Dashboard wait consumed the test budget and the failure was reported against a later Playground control. | Resolved | 1 January 2027 |
