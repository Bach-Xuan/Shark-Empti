# PRODUCT REQUIREMENTS

<strong>SHARK EMPTI · V2.2.0</strong>

Shark Empti helps learners practise a topic, review mistakes and choose what to study next in **English or Vietnamese**. This document defines **product scope**, **acceptance criteria** and **release gates**.

Start with the [project overview](../README.md). Use the [security policy](../SECURITY.md) to report vulnerabilities privately. For implementation details, see the [architecture](ARCHITECTURE.md), [technical reference](TECHNICAL_DOCUMENTATION.md) and [data map](backend.json). The [validation guide](VALIDATION.md) distinguishes requirements from verified results.

## USERS AND SCOPE

| User | Need | Boundary |
|---|---|---|
| **Visitor** | Understand the service, eligibility, privacy and support options before signing in | Public information must work without Firebase initialization or camera access. |
| **Learner** | Complete a study session, recover interrupted work, review evidence and practise again | Learning requires an authenticated identity and current service acknowledgement. Learners self-declare eligibility at age 16 or above. |
| **Community member** | Discuss a problem or attempt a shared exam | Public records expose only approved fields. Posting, reactions, submissions and reports require server admission. |
| **Account owner** | Obtain a copy of data, request deletion and follow progress | Account controls remain reachable if learning setup fails. A receipt grants limited status access. |
| **Moderator or operator** | Process reports, maintain availability and recover data | Privileged decisions require server checks. Restore uses an isolated target and a deletion reconciliation step. |

Shark Empti does not provide accredited assessment, medical attention monitoring, a cash wallet or a general-purpose messaging service. *Shark Coins are symbolic.* **AI and Focus Shield estimates** must be presented with their limits. Contact links open the learner’s email client. *An outbound mail provider is outside this scope.*

<a id="journeys"></a>

## JOURNEYS AND ACCEPTANCE CRITERIA

Use the [flow guide](FLOW.md) for entry points, HTTP methods and retry transitions. The [design guide](DESIGN.md) defines layout, interaction and recovery patterns.

| ID | Journey | Observable acceptance criteria |
|---|---|---|
| R01 | **Visit → sign in → acknowledge** | The visitor can switch language and theme. A learner can retry failed initialization. Changing accounts clears the previous learner’s view and drafts. Direct protected requests enforce consent. |
| R02 | **Setup → Quiz → Result** | Accept a clear interdisciplinary objective, adapt it to the learner’s grade and supply necessary data and prerequisite formulas. Validate topic, count and timer before generation. Respect exclusions, language, question type and the selected cognitive level. Across Quiz, Practice and Arena, accept integer and decimal short answers fitting [four fixed, auto-advancing squares](DESIGN.md#answer-entry-and-skill-estimates), including any minus and decimal point or comma. Allow a single minus only in the first square. Require digits on both sides of the decimal separator, including the leading zero in `-0.5`. Accept only `0` for a zero answer, including after rounding. Keep `-0` editable as a decimal prefix. Request a decimal keypad on mobile, block paste and drops, and submit only through the answer button. State any required rounding precision in the question. Mixed concentrates on Application with more weight on the two lower levels than on the two higher ones. Restore the original timer in the same tab. A failed save keeps answers and retry identity. Replaying an accepted result creates no duplicate. |
| R03 | **Result → review → Shark Guru** | Preserve a completed result when feedback fails. If the analysis exceeds the record limit, save the answers and identify feedback retained only for the current session. Recover feedback for the same attempt without rewriting answers. Preserve chat through review and clear it on retake. Follow the [five scoring bands](TECHNICAL_DOCUMENTATION.md#ai-request-lifecycle) without reducing scores for sparse evidence. Require distinct references to answered questions per skill. Display N/A for unobserved skills. Distinguish critical and warning scores in both themes and name affected skills below the scores or chart. Keep skill estimates separate from the quiz score. Round whole percentages consistently across views and storage, including 23/40 to 58%. Every answered miss receives one indexed category. A large input must preserve item order and verdicts even when explanations are omitted. Shark Guru responds to the current task and avoids personal profiling or invented metrics. |
| R04 | **Dashboard → Playground** | Charts identify the loaded history scope. Keep the newest distinct insights per topic. Preserve the expanded attempt by ID when the history feed changes. Offer loaded topics even when feedback is missing. A recommendation opens the relevant practice or flashcard topic. Keep the selected topic across language changes. Hold the topic and count through generation. Target relevant mistakes from loaded history when available and use concept practice otherwise. Shuffle independent active-recall cards with at most three consecutive cards of one form. Retry failed archive writes without duplicating records. |
| R05 | **Notes → Profile → report** | Both editors wait for a confirmed note and preserve local text on conflict. Owners can reload or explicitly overwrite the latest revision. Preview, copy and print respect the selected sessions in both languages. |
| R06 | **Forum → discussion → moderation** | Search and subject filters clearly identify their loaded scope. A retry cannot duplicate a post. Failed reactions restore confirmed state and explain recovery. Reports stay private. Removed parents cannot expose orphaned public comments. |
| R07 | **Arena → start → submit → ranking** | Keep answer keys and scoring on the server. Bound loading and requests. Resume each exam independently with its original attempt ID and elapsed time. Withhold coaching during answering. Distinguish timed-out items from every listed option, including `-`. A repeated submission returns the accepted result without another ranking or reward. Late or ineligible attempts cannot earn ranked credit. |
| R08 | **Focus Shield → opt in → stop** | Request camera access only after user action. Run inference locally, pause sampling while hidden and release tracks on close. Denial leaves the study flow available. |
| R09 | **Data controls → export or delete → receipt** | Require recent authentication for sensitive jobs. Enforce deletion barriers, bounded access to export parts and minimal receipt status. Resume interrupted work from a durable checkpoint. |
| R10 | **Backup → isolated restore → reconciliation** | Verify counts, identities and deletion exclusions. Rehearse an interrupted Auth import on a fresh staging-scale target and measure recovery against the four-hour objective before acceptance. |

<a id="system-contracts"></a>

## SYSTEM AND DATA REQUIREMENTS

**Continuity across versions.** Preserve valid progress when a numeric rule changes. Require explicit re-entry for affected answers. An equivalent Practice retry must acknowledge the existing result without changing its score. A new Arena request after the ranking deadline must allow a full unranked practice session. See [recovery checks](VERIFICATION.md#defects).

- **Identity and persistence.** Firebase Auth identifies the owner. Firestore Rules constrain browser access. Next.js validates protected requests and rechecks authorization inside business transactions. History, practice and flashcards use stable record IDs. Keep private records separate from versioned public projections.
- **AI.** The server owns the OpenRouter key and fixes all seven operations to `openai/gpt-6-luna` with medium reasoning effort. Use the [system prompts](AI_PROMPTS.md) and validate input and output per operation. Each eligible attempt makes at most one provider call. Only equivalent academic checks may reuse a validated decision after owner and quota checks. New content requests must remain independent. Bound retries, respect cancellation and recover a lost response from the owner’s ledger before retrying.
- **Continuity.** Bound subscriptions, retries and worker leases. Allow meaningful progress during optional-service failures. Never grant a permission, award a coin or confirm a destructive operation from an optimistic or cached value.
- **Operations.** Signed QStash deliveries coordinate workers. Firestore retention can run independently of account exports. Encrypt private backup and export parts in B2. See [account operations](ACCOUNT_OPERATIONS.md) and [configuration](CONFIGURATION.md).
- **Discovery and privacy.** Publish stable public descriptions, canonical URLs and structured metadata. Exclude learner records, account routes, user-generated content and APIs from discovery inventories. Enforce confidentiality through authentication, authorization and Rules.

<a id="release-gates"></a>

## RELEASE AND CHANGE CONTROL

| Gate | Required evidence |
|---|---|
| **Behaviour** | Exercise success, denial, interruption and recovery for affected journeys with non-empty fixtures. Check cross-account isolation and replay of sensitive writes. |
| **Experience** | Review bilingual copy, keyboard access, focus, touch layouts, loading, empty and failure states. Compare bundle and browser samples under the same conditions. |
| **Privacy** | Inspect public build artifacts, browser requests, cookies and browser storage. Distinguish Firebase Web configuration and user credentials from privileged secrets. |
| **Operations** | Verify the deployed environment, provider configuration, indexes and worker delivery separately. Verify each minimum browser target on its intended platform, including Safari, Chrome and Firefox on both iOS and iPadOS. |

The [validation guide](VALIDATION.md) records procedures and evidence limits. The [verification matrix](VERIFICATION.md) maps each finding to its regression or inspection source. The [audit register](AUDIT_REPORT.md) tracks unresolved and resolved findings. For **R10**, use the [interrupted restore checkpoints](VALIDATION.md#v09-recovery-time) to assess recovery time. For **browser support**, match each [native test result](VALIDATION.md#v10-browser-and-device-coverage) to the requested version and device. *A local test cannot establish hosted acceptance.* For a scope change, update the affected journey and criteria here, then reconcile the flow, design, data contracts, configuration and validation evidence in the same change. Record any outstanding acceptance gap in the register.
