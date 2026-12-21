# TECHNICAL REFERENCE

<strong>SHARK EMPTI · V2.2.0</strong>

[Product requirements](PRD.md) · [system and data requirements](PRD.md#system-contracts)

Use this reference to trace **data ownership**, **authorization** and **recovery**. The [architecture](ARCHITECTURE.md) maps the services, the [data map](backend.json) lists stored fields and the [configuration guide](CONFIGURATION.md) describes deployment settings.

*When descriptions differ, check the executable source, schemas, Rules and active configuration.*

The [application flow guide](FLOW.md) traces entry points, server decisions, persistence and recovery for each feature.

| On this page | Sections |
|---|---|
| **Runtime** | [Sources of truth](#sources-of-truth) · [Runtime and ownership](#runtime-and-ownership) · [Data and storage](#data-and-storage) |
| **Contracts** | [API and authorization](#api-and-authorization) · [AI request lifecycle](#ai-request-lifecycle) · [Focus Shield and client safety](#focus-shield-and-client-safety) |
| **Reference** | [Dependencies and verification](#dependencies-and-verification) · [Technical glossary](#technical-glossary) |

---

## SOURCES OF TRUTH

| Concern | Authority |
|---|---|
| **Runtime, dependency ranges and resolutions** | `package.json`, `.nvmrc`, `package-lock.json` |
| **Client/server environment and initialization** | `src/firebase/config.ts`, `src/lib/firebase-admin.ts`, `.env.example` |
| **API behavior and authentication** | `src/app/api/**/route.ts`, `src/lib/server-api.ts` |
| **Client authorization and indexes** | `firestore.rules`, `firestore.indexes.json`, `firebase.json` |
| **AI operations, state and provider** | `src/ai/operation-registry.ts`, `src/ai/client.ts`, `src/ai/generation-store.ts`, `src/ai/openrouter.ts` |
| **Stored data validation** | `src/lib/learning-records.ts`, `src/lib/data-limits.ts`, history/profile readers, `firestore.rules` |
| **Jobs, backup and deletion** | `src/lib/jobs/`, [account operations](ACCOUNT_OPERATIONS.md) |
| **Tests, CI and budgets** | `package.json`, test configs, `.github/workflows/ci.yml`, `config/bundle-budgets.json` |

`backend.json` is a descriptive inventory: editing it creates no collection, index, migration or policy.

## RUNTIME AND OWNERSHIP

The page proxy sets the browser's resource policy and forwards the **same nonce** to the App Router renderer. Browser and CDN no-store headers keep each nonce-bearing response together. Versioned scripts retain **immutable caching**. The root layout already reads request cookies for each page. Next.js applies the nonce to hydration scripts, and the About page also applies it to its structured data. Firebase sign-in and Firestore reads use the destinations listed in the [browser security policy](CONFIGURATION.md#browser-security-policy).

Next.js App Router owns public pages, API routes and the private learning UI. The root layout owns styles, language/theme and route-aware providers. Public information pages and ordinary 404s do not initialize Firebase/camera UI. Guest login and registration initialize Firebase App and Auth. Opening the Google sign-in popup also starts downloading the Firestore and consent modules. Restored sessions request them when Auth identifies the user. Profile reads and repairs begin only for an authenticated learner, followed by the service consent check. Account data controls can open independently of learning consent. Public Forum and Arena readers initialize Firestore when their routes require data. UID-keyed private state resets on account change, while preferences remain outside it. Bootstrap repairs missing public fields without overwriting biography/coins and removes legacy public email; failures retain Auth and offer retry.

Setup → academic validation → question generation → Quiz answers/feedback → Result → `users/{uid}/history/{id}` → Dashboard is the primary learning flow. Quiz, Flashcard and Practice persistence, Arena and Forum use authenticated server APIs. Dashboard/Playground and TensorFlow resources load on demand; KaTeX loads for math. Render boundaries catch render failures, while handlers must handle network, subscription, camera and clipboard failures at their source.

The validated essential `shark_preferences` cookie aligns SSR/client language and theme. Legacy preferences migrate, and storage events synchronize tabs. Catalogs provide VI/EN parity; user-created content, model IDs, error codes and mathematical notation are not automatically translated. Local Inter/Space Grotesk assets include Vietnamese and OFL licenses. Loading skeletons follow route layout with bounded recovery states; reduced motion and focus behavior remain supported.

Browser-generated request IDs use native `crypto.randomUUID()` where available and the same UUID v4 format from `crypto.getRandomValues()` otherwise. This preserves request identity and API validation on Safari releases that lack the native UUID method. The paginated reader and profile bootstrap use indexed access and prototype-safe own-property checks supported at the [desktop and mobile browser targets](../README.md#browser-compatibility).

**WebKit transport.** The [Firestore selector](../src/firebase/firestore-transport.ts) enables forced long polling with auto-detection disabled and a five-second hanging GET for WebKit user agents. This includes Chrome (`CriOS`) and Firefox (`FxiOS`) at the iOS and iPadOS baseline. Other engines use SDK defaults. The [transport tests](../tests/firestore-transport.test.ts) check user-agent matching. [Device acceptance](VALIDATION.md#v10-browser-and-device-coverage) also requires a persisted learning session. More frequent empty requests may affect bandwidth. Shared document/paged readers use 15-second deadlines, safe errors and retry; deployment and exact minimum browser acceptance remain separate.

## DATA AND STORAGE

| Scope | Principal records and access |
|---|---|
| `users/{uid}` | Public-shaped profile; owner reads, known-UID reads restricted to public fields, list/root deletion denied; email stays in Auth and coins are server-owned. |
| `users/{uid}/history`, `notes`, `activity`, `flashcards`, `practice` | Owner learning data. Readers accept supported legacy omissions and reject malformed core data without silently deleting it. |
| `forumPosts/{postId}/comments/{commentId}` | Versioned public projections expose counts. Comment reads require a live public parent. Canonical posts, comments and membership stay private. Authenticated, budgeted APIs own mutations. |
| `arenaExams/{examId}/rankings/{rankingId}` | V2 metadata and eligible ranking projections use public ranking IDs. Canonical attempts, answer keys, sessions, eligibility and legacy backups stay private. |
| `_communityReports`, `_moderationArchives`, `_moderationActions` | Private reports, reversible archives and decision history; current server-assigned moderator claim is required for decisions. |
| `_aiGenerations`, `_aiQuota`, `_requestBudgets`, `_requestReceipts` | Server-owned generation state, leases, usage budgets and idempotency receipts; browser access is denied. |
| `_forumDeletions` | Owner-readable, server-written deletion tombstones for recovery and ID-reuse prevention. |
| `_accountJobs`, `_accountLocks`, `_deletionJournal`, worker/budget/service state | Private background operations and account protection; see [account operations](ACCOUNT_OPERATIONS.md). |

[backend.json](backend.json) contains the complete path/entity/interface inventory. Firestore date fields use Timestamp, including history `date` and Flashcard/Practice `createdAt`. History preserves the completion instant across save retries; Flashcard/Practice creation uses server timestamps. The shared `readTimeMillis` boundary normalizes Timestamp, Date and supported legacy ISO values to UTC epoch milliseconds for application types, sorting, formatting and JSON drafts. Invalid required history dates are rejected; optional presentation dates remain unknown. Explicit `*Ms` protocol/lease fields and durations remain numeric; activity uses local-day `YYYY-MM-DD` keys rather than instants. JSON exports retain tagged Timestamp values, while external Auth metadata and diagnostic reports use their own serialization contracts. History versions 1/2 and selected unversioned legacy records are supported; unknown future versions are rejected.

New Quiz/Flashcard/Practice records use authenticated PUT `/api/learning/{kind}/{recordId}` with a stable UUID. Complete nested schemas reject unknown fields, mismatched result counts and inconsistent Practice questions/answers/score. Limits are 50 items, 20,000 characters per question/explanation/card side, 2,000 per answer, 200 per topic/concept, 750,000 serialized payload bytes and 800,000 streamed body bytes. The API derives `userId`, persists `writeFingerprint` and canonical Timestamp fields, and commits count/byte reservations with creation. An unchanged retry returns the existing record without changing its timestamp or consuming another business-write reservation; a changed payload or occupied legacy ID conflicts. Traffic admission still applies to retries. The client repeats a recoverable request at most once with the same immutable body and ID; explicit input/auth/conflict/rate errors remain visible.

**Shared question contract.** [Question validation](../src/ai/question-schema.ts) covers option counts, unique choices, answer keys and numeric syntax. Section labels have a **200-character** limit and difficulty labels have a **100-character** limit. Generation checks the requested level or the exact Mixed allocation. [Archive sizing](../src/lib/learning-payload.ts) reserves space for the longest selectable answer per item. The API checks the actual serialized record and validates submitted choices and verdicts.

**Practice V2.** The questions array owns prompts, keys, choices and explanations. Each ordered `userAnswers` entry contains only `userAnswer` and `isCorrect`. The API recomputes verdicts and checks the rounded percentage. [Draft recovery](../src/lib/learning-drafts.ts) reconstructs the review from the corresponding question. Unversioned writes still require matching full answers. Existing records need no rewrite.

PATCH on a history record replaces only validated analysis and bilingual topic labels, preserving completion time, answers, creation fingerprint and unrelated legacy fields, including nested configuration keys. Identical feedback replay is a no-op. Owner legacy reads and explicit private-record deletion remain available without renewed consent; unknown private paths and direct SDK writes to complex learning records are denied. No existing records are migrated or deleted by this validation change.

Before its first save, Quiz freezes and checkpoints the entire creation payload, including the completion instant, original locale and feedback that fits. A reload restores this pending completion directly to retry, superseding stale question progress without another generation. The checkpoint stores the payload once within the existing same-tab size/expiry contract. User reset/discard and owner changes retain their existing revocation boundaries.

Direct SDK writes are restricted to bounded public-profile changes, `notes/main` and `activity/main`. Names/photo URLs/biographies are limited to 200/2,048/20,000 characters; new profiles require server creation/update timestamps, existing native creation timestamps are immutable and coins remain server-owned. Notes allow up to 20,000 characters with a server update timestamp and a revision that starts at one and increments by one per write. The editor pins the original text and revision and compares both inside the transaction, including on retry. A legacy note without a revision starts at zero. Activity adds at most one real local calendar date with value `true`, preserves existing leaves and stops growing at 5,000 entries; legacy oversized maps remain readable and permit unchanged-day replay. Presentation filters malformed activity leaves without rewriting storage. Updates preserve unrelated legacy fields; stricter new-write bounds do not truncate existing notes or history feedback.

Setup starts one shared history reader during an idle period after the controls become interactive. Browsers without an idle callback use a short timer. Dashboard and Playground activate the same reader immediately and retain its first pages when switching between them. Quiz and Result release the reader. Profile opens history for report selection, keeps it through preview and printing, and releases it when the report closes. Loading, retry, empty results and pagination appear beside the requested data.

Report generation requires a successful history read and at least one selected session present in the loaded pages. Preview, copy and print use the session rows captured at generation. Closing the report clears the selection. Switching accounts invalidates the previous learner’s selection and preview. [Report implementation](../src/hooks/use-profile-report.ts)

Quiz history opens one live `orderBy("date", "desc")` query limited to 50 records. Each subsequent page starts after the last document snapshot, preserving Firestore’s document-ID tie-break when sessions share a timestamp. First-page changes reset the visible prefix. Search, reports and statistics use the exposed records. Quiz `date` and Flashcard/Practice `createdAt` use native Firestore Timestamp storage. Existing content needs a verified [timestamp migration](CONFIGURATION.md#timestamp-migration) before rollout. Authorized retries and feedback writes normalize valid legacy instants in their existing transaction. Restore normalizes those fields before writing archive rows.

Quiz/Practice wait for stable-ID persistence; Flashcard save failure leaves generated cards usable with an error. Owner-scoped sessionStorage drafts for Quiz, Practice and Flashcards expire after 24 hours without a checkpoint and are limited to 1 MB; they do not sync across devices/tabs. Auth transitions invalidate other-owner drafts, and completion/discard clears them. Leave guards are best-effort, not guaranteed persistence. Roadmap checkboxes use `shark_roadmap_checks:v2:{uid}` and stable content identities; older positional keys are retained but not imported because their identities are ambiguous.

AI generation reads, replay, claims, cancellation and finalization reject expired records. Signed Firestore retention can run with `RETENTION_ENABLED=true` independently of B2/account jobs; quota expiry is rechecked inside the deleting transaction. Logical expiry differs from physical cleanup: Arena sessions and AI generation use 24-hour bounds; request receipts expire after seven days but replay while retained; budgets retain their configured recovery/refill periods. Forum deletion tombstones have no TTL because they prevent ID reuse. Spark uses ordinary expiry indexes and signed bounded cleanup; native TTL is outside this plan. See [retention](ACCOUNT_OPERATIONS.md#retention-on-spark).

Client data ownership also matters during delayed responses. Profile biography and Quick Notes retain dirty drafts through snapshots and failed saves; owner changes invalidate old completions. History save IDs remain stable across retries. Activity updates write the current local-day leaf and timestamp rather than replacing a cached map, so concurrent days do not overwrite one another. Stored dates are adapted at the reader boundary; updating the descriptive data map alone does not migrate them.

The preference cookie stores a validated locale/theme value; SSR and client use the same choice. Policy/age acknowledgement is server-owned under `_serviceConsents/{uid}`. Authenticated GET/POST `/api/account/consent` inspect or confirm the current policy with explicit self-declared age 16+ eligibility and a server timestamp, without a date-of-birth field or independent age verification. Legacy `users/{uid}/preferences/service` records are retained but never authorize features. Business API access and mutation transactions, request budgets and private learning writes require current consent. Profile provisioning and the consent-status read start concurrently. Learning controls wait for both decisions. Profile provisioning and owner reads remain available before acknowledgement; `/account/data` bypasses profile provisioning and learning consent so data rights remain accessible. Account export/deletion retain authentication, budgets, fresh-auth and write-barrier requirements. A deletion receipt is essential browser storage and is also available as a local file. Neither preference nor receipt is an advertising or analytics identifier.

Forum reaction subscriptions use the signed-in UID and the unique set of post/comment IDs on screen. Sorting or repeating the same targets preserves the live listeners and confirmed reactions. Changes to the account or membership start a fresh set of owner-scoped queries, with up to 30 IDs per query.

## API AND AUTHORIZATION

Client Google sign-in uses Firebase Auth. Routes verify bounded, nonempty bearer ID tokens via Admin Auth with revocation/disabled-account checking and derive identity server-side. Invalid, expired, revoked or disabled sessions receive a safe 401; Auth infrastructure failure receives 503 rather than being misclassified as an invalid session. Recent authentication is additionally required for account-job creation. Outside Emulators, Admin requires structurally valid `FIREBASE_ADMIN_*` values matching the Web project; Emulator mode requires both Auth/Firestore hosts and a `demo-` project. Admin bypasses Rules, so each route enforces authorization, payload and transaction rules itself. Revocation checking adds an Auth lookup whose deployed latency and quota require measurement.

Shared JSON reading enforces each route's UTF-8 byte limit, a ten-second deadline and cancellation. Errors return safe `{ error, code, values }` responses without credentials, provider bodies or raw stacks. API schemas and route code define domain-specific bounds.

Ordinary business writes reject any existing account-lock document and active maintenance barrier. Learning persistence rechecks consent and these barriers transactionally after reading the request body. Provisional learning admission is 180 requests per user and 1,800 globally per minute; business writes allow 120 per user and 1,200 globally per hour with 24/240 MB byte allowances. `src/lib/request-budget.ts` is authoritative; these ceilings are not measured production capacity. Learning fingerprints reside with the owner record and follow its export, backup and deletion lifetime.

New idempotency receipts use `fingerprintVersion: 2` and canonical JSON object ordering, including nested objects; array order remains significant. Retained receipts without that version preserve their original insertion-order comparison because their original payload is not stored and cannot be safely reconstructed. No migration discards receipts or weakens changed-payload conflicts. Receipt identity, business effects and budget reservations remain transactional.

### ARENA

`POST /api/arena` validates questions and creates public V2 metadata without questions plus a private answer bank. `POST /api/arena/{examId}/start` accepts a UUID and commits a private session; retries retain the first eligible server clock. `POST /api/arena/{examId}/submit` accepts at most 50 answers and the same UUID, grades server-side, and atomically commits the session, compact receipt, score and eligible reward. Same-ID replays recover the result; changed answers conflict.

Only a non-author's first eligible completion ranks/earns symbolic coins. Retakes, authors, legacy practice and submissions outside the timer plus grace cannot earn rank/rewards. Duration is server-observed; top-ten ordering uses score, duration and ID. Canonical review appears after accepted submission. The migration inventories and backs up legacy exams before converting eligible records to practice-only; previously exposed answers cannot become a new rewarded competition. This is community practice, not a proctored exam.

Start accepts at most 4 KB and returns prompts without private keys/explanations after the session commits. Submission accepts the start UUID and up to 50 answers of 2,000 characters each. The **601,000-byte** ceiling covers JSON escaping of every code unit plus the envelope. Choices must match the supplied options. The client sends `""` for an unanswered position at expiry. The server checks the deadline before accepting that marker. It also accepts the legacy `-` marker after expiry if the item does not offer `-` as a choice. A listed `-` always counts as a selection. Older submissions that encoded both cases identically cannot be disambiguated. A configured timer has five seconds' transport grace; the ranked first-start eligibility window is at most 24 hours and a new UUID cannot reopen it. One participant occupies one V2 leaderboard slot; only the first eligible non-author receives the one-time 50-point pioneer bonus. Existing attempts are not retroactively ranked. Sharing released answers, external assistance and multiple accounts remain outside any proctoring claim.

**Percentage scoring.** [Quiz, Practice and Arena](../src/lib/arena-scoring.ts) multiply the correct count by 100 before dividing by the question count and rounding to the nearest integer. The Dashboard applies the same rule to error counts. This preserves the exact midpoint at 23/40, which rounds to **58%**. Arena review displays the score from the accepted receipt, including on replay. Existing rankings and awards remain unchanged.

**Attempt recovery.** The exam and ranking listeners each allow **15 seconds** for the first snapshot. Creation, start and submission each allow **30 seconds** across token acquisition, HTTP and JSON parsing. A timeout leaves the outcome uncertain. The tab keeps separate session and progress keys per owner and exam. It saves the start UUID before sending and reuses it after a lost response. A matching older draft can be carried forward. The client derives elapsed time from `serverNowMs - startedAtMs`, updates on visibility changes and uses a monotonic clock between updates. Server grading remains authoritative.

The client preserves the exact serialized submission and UUID for a transport retry. A deliberate retake resets that snapshot and receives a new UUID. Score review appears after server acknowledgement; Guru assistance is disabled during the attempt and becomes available after completion. AI feedback is outside timed answering.

<a id="forum-moderation-and-account-controls"></a>

### FORUM, MODERATION AND ACCOUNT CONTROLS

Learning writes and community mutations verify the token against revocation, then check the account lock, maintenance state and consent together in the traffic transaction. The business transaction repeats the checks before committing. This removes a redundant round trip without trusting the earlier authorization after an intervening change.

Traffic admission is separate from transactional business quota. Forum mutations, reports and Arena creation/start/submit use `community-traffic` after shared identity/account checks and before parsing or resource lookups. Moderator admission precedes the additional current-role lookup and queue/body work. Invalid, missing-resource, forbidden and replayed requests still consume admitted traffic; a receipt replay does not reserve another business-write allowance.

| Traffic scope | Subject token capacity | Global token capacity | Refill duration |
|---|---:|---:|---|
| **Community** | 180 per UID | 1,800 | One minute |
| **Moderation** | 30 per UID | 300 | One minute |
| **Account jobs/controls** | 60 per UID | 600 | One minute |
| **Deletion-receipt status** | Global only | 600 | One minute |

These are token-bucket capacities/refill periods, not fixed calendar-window or daily spending caps. Job creation/list/status/download admission precedes private-job or storage reads. Owner status reads retain consent/lock/maintenance exceptions; new job creation retains recent-auth and backup-barrier checks. Receipt-only status validates the 43-character base64url HMAC format before database work, then charges a separate global bucket before looking up the job or comparing the credential. It stores no receipt identifier, trusts no forwarded IP header and remains available after Auth deletion. Authentication/admission itself still has a cost; edge abuse protection and deployed capacity remain separate acceptance gates. UID budget scopes follow the existing export/deletion catalog; no job phases are renumbered.

Authenticated, budgeted APIs create/edit/like posts and create/edit/like/delete comments. Parent/tombstone checks, author ownership, counters and receipt replay are transactional. Post deletion atomically removes the parent and creates an owner-readable tombstone. Cleanup queries at most 100 descendant document names per page, including arbitrary legacy collections and descendants below missing parents. Every delete batch and final tombstone update rechecks owner authority, consent, account locks and backup maintenance in the same committing transaction. A newly active guard stops cleanup with the marker pending; owner retry re-enumerates the remaining prefix. Existing orphan roots without attributable ownership are not swept automatically.

`src/lib/firestore-descendants.ts` uses a parent-scoped, name-only [Firestore structured query](https://cloud.google.com/firestore/docs/reference/rest/v1/StructuredQuery#CollectionSelector) through [runQuery](https://cloud.google.com/firestore/docs/reference/rest/v1/projects.databases.documents/runQuery), with a ten-second/one-megabyte response bound. It accepts only the configured default database, rejects redirects and validates every returned path before planning deletion. It does not depend on private SDK query constructors or background-account-service enablement. Total cascade duration and deployed permissions still require environment acceptance.

Reports and moderation use private server APIs. Current `moderator: true` Admin claims authorize each hide/restore; archived content cannot overwrite a live post or deletion tombstone. No role or staffed response SLA is implied by operator contact. Account export/deletion jobs and minimal post-sign-out receipts are documented in [account operations](ACCOUNT_OPERATIONS.md); old manual-review requests never initiate deletion automatically.

`src/lib/account-polling.ts` owns serial read-only status recovery for account controls and public receipts. Requests have fresh signals/deadlines, bounded exponential recovery, hidden-tab suspension and throttled online/visible-focus resumption. Terminal/unavailable results stop automatic reads; auth/protocol denials require explicit refresh. `src/lib/account-status-client.ts` validates owner/minimal receipt DTOs and binds receipt IDs. Rejected Auth can fall back to a currently held minimal receipt, while ordinary rate rejection does not use a second access path. Late requests and earlier receipt-file selections cannot replace newer state. HTTP status is retained for retry classification without forwarding raw response details.

Forum endpoints include POST /api/forum, PATCH /api/forum/{postId}, POST /api/forum/{postId}/comments and authenticated DELETE routes for comments and posts. Comment content is trimmed to 1–2,000 characters. Reaction requests express a desired state; receipt replays are idempotent, while new no-op IDs still consume mutation allowance. The moderation queue defaults to open reports, with a separate hidden-report list. Each page exposes up to 50 records ordered by creation time and document ID, with an opaque status-bound continuation cursor; deletion of the previous page boundary does not prevent continuation. Restoration cannot overwrite live content, and a comment decision adjusts its parent counter. Decisions retain actor, reason and time in private records. Budget ceilings are provisional, not calibrated production capacity.

Public home/about offer SSR content and descriptive/canonical/social metadata; only these stable routes enter the sitemap, which is empty in preview/demo. Forum/Arena remain publicly readable but UGC, account, moderation and service-information routes are noindex/nofollow. Robots permits page crawling to observe noindex and disallows API routes. SITE_URL must match the deployed origin; local metadata checks do not establish crawler acceptance.

Forum clients read versioned metadata from `forumPosts`; canonical `posts` and reaction membership remain server-private. Desired-state reactions atomically synchronize canonical counts, public counts, receipts and the flat owner view at `users/{uid}/forumReactions/{hash}`. An unchanged-like request repairs missing own state; replay cannot reapply an older intent. Own-state subscriptions query explicit target hashes in chunks of 30 and require server confirmation, with bounded timeout/retry and account-change isolation. Public Arena rankings use independent UUIDs under `arenaExams/{examId}/rankings`; attributable attempts remain private and `users/{uid}/arenaRankings/{examId}` supports own-row highlighting. Intentional public author attribution remains. Moderation and account deletion synchronize projections, and isolated restore rebuilds them after deletion-journal scrubbing. The guarded migration preserves canonical unknown fields and reports conflicts. Local tests do not establish deployed conversion, index readiness or browser acceptance; the [audit register](AUDIT_REPORT.md) records the D41 implementation as resolved.

<a id="ai-request-lifecycle"></a>

## AI REQUEST LIFECYCLE

Shark Guru retains references to successful user/reply pairs in the current quiz session. The personal quiz attempt ID scopes the transcript, unsent input and request history from the start of the quiz through result review. Finishing the same attempt or recovering its feedback preserves the conversation and any in-flight reply. A separate cursor tracks the ordinary recent-history window. Failed exchanges and replies arriving after the quiz changes do not enter this history. For one exact passage in straight or curly double quotes, the client can substitute its unique omitted source pair for the oldest selected pair large enough to hold it. Both messages move together in chronological order. Ambiguous, already present or oversized matches leave the selection intact. The quiz selection and the ordinary request’s byte budget are preserved. Recall runs locally and adds no provider request or persistent transcript.

Seven operations cover academic validation, question generation, Flashcards, Practice, short-answer analysis, quiz feedback and coaching. `POST /api/ai/generations` authenticates before bounded parsing, validates input and creates/replays an owner-bound record. `POST .../{id}/attempt` claims a lease, makes at most one provider request outside the transaction and finalizes only the matching lease. `GET` recovers authoritative status after response loss; `DELETE` requests cancellation. Each of the three allowed attempts uses `openai/gpt-6-luna` with fixed medium reasoning effort.

After five consecutive qualifying transport failures or provider 5xx responses, the [process-local circuit breaker](../src/ai/provider-availability.ts) declines new eligible claims for 15 seconds before reserving provider quota. Status, replay and cancellation remain available. Traffic admission still applies. A process restart resets this signal. Firestore remains authoritative for leases, ownership and quotas across instances. Ordinary retries use delays of 500 ms and 1,000 ms. The ledger enforces the earliest retry time even if a client asks again immediately.

The [academic validator](../src/ai/flows/academic-validation-flow.ts) and [question generator](../src/ai/flows/generate-questions-flow.ts) share a [subject and grade rule](../src/ai/config/prompts.ts). Accept interdisciplinary topics with a clear objective in the selected subject. Use grade to adapt vocabulary, prerequisites and examples. Require self-contained questions with all necessary values, assumptions and a prerequisite formula or hint when needed. The generator may supply example values. Request clarification only if ambiguity would change the quiz, including missing source material the task explicitly depends on. A clear mismatch receives a brief correction.

Quiz and Arena use five cognitive levels. Recognition recalls a fact, Comprehension interprets a relationship, Application uses a familiar method, Advanced Application combines steps in an unfamiliar context and Master evaluates or synthesizes ideas. A fixed level applies to the whole set independently of question format. Mixed targets 16%, 26%, 36%, 16% and 6% respectively. Each slot goes to the largest deficit against the running target, with priority for Application when Comprehension would tie the peak. Rounding can omit levels in short sets. The server validates the resulting label counts, including 3, 5, 8, 3 and 1 for 20 questions. The prompt requires plausible distinct distractors and an independent solution check. [Regression tests](../tests/ai-validation.test.ts) cover every supported size. Structural checks cannot certify cognitive difficulty or factual correctness.

[Flashcards](../src/ai/flows/generate-flashcards-flow.ts) use independent active recall. Each provider card identifies its form as definition, reverse recall, condition, comparison, application or misconception. The server draws eligible cards randomly while reserving enough separators to avoid four identical forms in a row. A later run of the same form is allowed. An impossible distribution fails validation. Only the shuffled front/back pairs enter the result, draft and archive. The form check relies on accurate model labels. Topic selection uses the [original subject, grade and topic](../src/lib/roadmap-identity.ts) across language changes. The deck retains the label used for generation so a later language change cannot alter the archive retry.

[Practice](../src/ai/flows/generate-practice-flow.ts) receives an optional `mistakeContext` from the [loaded history](../src/lib/practice-context.ts). The UI snapshots up to three recent distinct missed questions in the selected subject, grade and original topic before validation. Generation receives only each question (500 characters), learner answer and answer key (120 characters each) alongside the concept, count and language. The client skips timeouts, incomplete or oversized examples. The [operation limits](backend.json) apply to the validated input. The prompt targets observable errors with new examples and uses a prerequisite, common misconception and application progression when the evidence is insufficient. This requires no additional history query or AI call.

### SHORT ANSWERS

Short answers accept integers and decimals within four characters. A leading ASCII minus and a single decimal point or comma each consume one character. A minus is valid only once and only in the first position. A decimal separator must have ASCII digits on both sides. Keep the leading zero for fractions below one in magnitude. **Zero has one valid spelling, `0`.** Generated keys and submissions follow the same rule even if rounding produces zero. `-0`, `00`, `0.0` and `-0,0` are invalid final values.

**Entry and recovery.** The [four-square input](DESIGN.md#answer-entry-and-skill-estimates) enforces this limit during entry. Drafts can retain an empty field, a leading minus or a separator after digits if space remains for a fractional digit. While editing, `-0` can become `-0.5` or `-0,5`. The field keeps the prefix visible and disables submission. Incompatible unfinished values clear without truncation. Restoring an older Quiz completion checks each answer against its question before offering a retry.

**Generation and grading.** Generation must fit the available slots and specify units and any required rounding precision. The prompt requests a decimal point in generated keys. The [shared comparator](../src/lib/arena-scoring.ts) checks both strings and normalizes the decimal separator for exact comparison. For example, `-0,5` equals `-0.5`. Both `-.25` and `-,25` lack the required zero. The full form `-0.25` exceeds the limit, so generation must adjust the task. Leading zeros count toward the limit. *Draft recovery can preserve an unfinished value such as* `-1,` *until the learner completes it.* See [D33, D50 and D79](VERIFICATION.md#defects) for grading and entry checks. Multiple separators, plus signs, whitespace, expressions and units are invalid.

Quiz and Practice grade locally and the learning API checks values and verdicts. Arena checks answers on the server. A lone minus is never a numeric answer. Review identifies a timeout with `errorCategory: "Time Expired"`. For choices, validation, grading and highlighting share [the same comparison](../src/lib/arena-scoring.ts). They trim surrounding whitespace and ignore case in the key. Submitted choices must still match a listed option exactly. Existing history remains readable. Incompatible keys prevent resuming a question set, same-question retakes or starting an Arena attempt.

The registered [short-answer operation](../src/ai/flows/short-answer-analysis-flow.ts) supports numeric explanations only. Its verdict must match the shared comparison. The interactive flows do not call it. All [seven system prompts](AI_PROMPTS.md) share a compact role, trust boundary and output contract. The generator prompts share data sufficiency, numeric formats, distractors and verification instructions. The adapter supplies the JSON-only requirement once.

### SKILL ASSESSMENT

**Evidence sent to the model.** [Feedback projection](../src/lib/learning-payload.ts) keeps every item in order within **131,072 UTF-8 bytes**. It omits option arrays, section labels and earlier AI comments. If necessary it removes explanations, then shortens prompts and answers by Unicode code point. The `abbreviated` flag identifies shortened rows. The full history still retains the original answers. When feedback would exceed the record limit, the quiz saves the underlying attempt and displays the analysis with a *session-only* notice. Review can reuse that response without another generation. The same notice applies when recovered analysis exceeds the space available for an update.

**Attribution.** Each answered miss must appear once in `mistakes`, using its zero-based `questionIndex`. The server derives totals, including timeouts and blank answers, and [checks the attempt](../src/lib/analysis-schema.ts) during generation and persistence. Fewer than eight answered items preclude strength and weakness labels. Dashboard and Shark Guru use the same item mapping. Within each topic, the newest distinct strengths, weaknesses and recommendations take precedence. Preserve the order within an attempt. Keep up to three strengths, three weaknesses and five recommendations. A legacy aggregate alone cannot classify a particular question. The fallback is *Unclassified*.

[Quiz feedback](../src/ai/flows/personalized-quiz-feedback-flow.ts) uses the [shared scale](../src/lib/score-bands.ts). Each relevant answer counts once per skill. The model selects a whole score before adjusting for limited evidence.

| Score | Evidence of performance |
|---:|---|
| **92–100** | Consistent mastery across varied tasks |
| **80–91** | Mostly correct work |
| **65–79** | Partial understanding |
| **40–64** | Inconsistent performance |
| **0–39** | Recurring gaps |

| Observations | Adjustment | Maximum score |
|---:|---|---:|
| **8 or more** | Keep the initial band | 100 |
| **4–7** | Lower by one band | 91 |
| **1–3** | Lower by two bands | 79 |
| **0** | Lower the answered-item accuracy band twice and mark the estimate as provisional | 39 |

**Evidence limits.** Reductions stop at the **lowest band**. An entirely unanswered attempt uses 39 as an unmeasured placeholder. Both languages must explain limited evidence. Group strengths and weaknesses require **at least eight relevant answers**. *A discount alone cannot establish a weakness.*

**Storage and display.** The schema requires six numbers, so these provisional estimates also enter aggregate charts. The model reports observations and actual bands lowered per skill in `skillEvidence`. The server checks bounds and consistency against the number of answered items without recomputing grades. Zero observations flag a provisional estimate separately. [Summary notes](DESIGN.md#answer-entry-and-skill-estimates) follow the scores and report adjusted attempts per skill. Older records can omit the metadata. Quiz correctness and Arena scoring are independent.

### COACHING

[Shark Guru](../src/ai/flows/ai-coaching-chatbot-flow.ts) adapts tone and depth to the current request, explicit language preferences and relevant session evidence. Hint requests stop before the answer. Direct questions can end after the answer. The assistant avoids personal profiling, unsupported diagnoses and claims of memory beyond the supplied context. [Flow tests](../tests/ai-flows.test.ts) cover the prompt and provider contracts. The [Playground tests](../tests/playground.test.tsx) exercise selection, evidence filtering and fallback.

Provider deadline is 20 seconds, lease 35 seconds, each client request 30 seconds and operation recovery 120 seconds. Creation-response loss retries the same UUID/input at most once; ambiguous attempt failures read status before another claim. Expired leases settle transactionally, release concurrency and advance or terminate within the attempt ceiling. Cancellation does not guarantee an already-dispatched provider request stops immediately. Provisional per-user/global quotas and traffic/storage token buckets are distinct from provider limits; calibration remains outstanding.

Provider bodies are bounded to 2,000,000 decoded bytes, persisted results to 750,000 serialized UTF-8 bytes. Parsing/schema/cross-field validation and persistence have content-free checkpoints with a hashed correlation ID. Safe errors omit prompts, outputs, credentials and raw provider responses. Production creation requires `AI_GENERATION_PROTOCOL_ENABLED=true`; local tests do not establish deployed timeouts, quota calibration or live recovery.

The server pins the model in `src/ai/config/model.ts`. OpenRouter receives the operation-specific JSON Schema in non-strict mode to support optional fields and object schemas. Zod validates each result, including cross-field constraints, before persistence. A 429/auth rejection is not treated as response loss. Retry-After hints longer than one minute end the current operation rather than overflowing or retrying early. Current provisional limits permit two concurrent generations per user and 30 weighted attempts per user / 300 globally per 15-minute fixed window, distinct from provider quota and admission byte/count buckets.

Ordinary API error responses carry a server-generated `X-Request-ID`. Server failures log the matching identifier, HTTP status and a fixed category. Request bodies, URLs and upstream error text stay out of this event.

Checkpoint events cover creation, claim, dispatch/receipt, parsing, validation, finalization and expired-lease recovery. Known Firestore failures produce a safe persistence classification; unexpected failures retain a generic boundary plus failed stage. Client cancellation is independently bounded and best-effort. The live deployed duration, proxy, privacy of telemetry and quota behavior require their own verification.

## FOCUS SHIELD AND CLIENT SAFETY

The Focus Shield launcher becomes interactive after hydration. Enabling Tracking Mode starts a session in a secure context with camera permission. The video plays continuously while the panel is open. The session loads TensorFlow and its model on demand, shows a placeholder until the first measured score and validates each single sigmoid output. A one-shot timer waits 800 ms after each sample finishes. A slow prediction therefore leaves an idle interval before the next prediction. Inference and tensor readback are still synchronous and can delay individual interactions on slower hardware. Hiding the document cancels the timer. Returning to the tab resumes sampling when due. Minimizing detaches the video and retains the stream for reopening. Closing or stopping releases tracks, timer and model. Local lifecycle tests do not establish attention accuracy, physical-device compatibility or permission-revocation behavior. AI and camera estimates are experimental, not diagnoses.

Dirty profile/notes/forum drafts survive relevant snapshots or failed saves. Stale asynchronous results are revoked after owner/configuration changes and unmount. Report printing uses an independent print surface and represents charts as tables. Native focus/visibility scrolling avoids moving controls during a pointer interaction; intentional smooth commands honor reduced motion.

Focus Shield ignores late camera/model completions after stop or account/session change, cancels its pending sample, stops tracks and detaches video on failures. TensorFlow backend resources can be shared, so only the feature's owned model is disposed. Printed reports use separate flow and page breaks, with tables for chart data. Keyboard focus remains visible, screen-reader labels use the active locale and user content is not translated. The [validation guide](VALIDATION.md) describes browser and device coverage. Attention accuracy requires independent labelled observations.

## DEPENDENCIES AND VERIFICATION

The manifest/lockfile govern exact dependencies. Runtime includes Next/React, Firebase, Zod, Radix, TensorFlow, KaTeX and Recharts; development uses TypeScript, ESLint, Vitest, Firebase Emulators and Playwright. Dashboard loads Recharts with its responsive bar and radar charts, axes and tooltips. Focus Shield dynamically imports TensorFlow.js for its trained concentration classifier when tracking starts. A face-presence detector would change that score. TypeScript is a development tool, and the installed parser declares support through TypeScript 6.0. The project pins Node 24, a supported [Node.js LTS line](https://nodejs.org/en/about/previous-releases). The parent-scoped Firestore/gRPC override is intentional and requires reassessment on parent updates. The Firebase CLI supplies its CSV/streaming JSON stack. Additional consumer tests cover Pub/Sub resource paths, CLI globbing, gaxios multipart boundaries and TypeScript parser patterns. Maintenance checks imports and lock agreement; advisory assessment uses the separate registry-backed command. See [validation](VALIDATION.md) for commands, output, demo-build fingerprinting, browser coverage and cleanup.

<a id="technical-glossary"></a>
## TECHNICAL GLOSSARY

| Term | Meaning |
|---|---|
| **Generation / attempt** | One AI operation / one server-claimed call on the fixed model; Arena attempts are a separate concept. |
| **Ledger / lease** | Private generation state / temporary ownership fenced at finalization. |
| **Idempotency receipt** | Stored request fingerprint/result that prevents repeated effects while retained. |
| **Tombstone** | Persistent Forum deletion marker for recovery and post-ID reuse prevention. |
| **Expiry / cleanup** | Application authorization deadline / later bounded physical deletion. |
| **Loaded-record scope** | Search, statistics and reports include only pages fetched by the client. |
| **Staging / canary** | Isolated pre-release verification / limited exposure with defined stop criteria. |
