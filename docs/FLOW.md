# APPLICATION FLOWS

<strong>SHARK EMPTI · V2.2.0</strong>

[Product requirements](PRD.md) · [journey acceptance criteria](PRD.md#journeys)

Follow each action from the interface to its stored result and recovery path. **Personal quizzes** write **learning history**. **Arena attempts** use the same interface, but the server grades the answers and determines **ranking eligibility**.

For field definitions, collection paths and component ownership, see the [backend data map](backend.json) and [technical documentation](TECHNICAL_DOCUMENTATION.md). The [system architecture](ARCHITECTURE.md) maps the components behind these flows. The [interface design guide](DESIGN.md) describes how these flows appear to learners.

| On this page | Sections |
|---|---|
| **Learning** | [Entry, identity and consent](#entry-identity-and-consent) · [Personal learning](#personal-learning) · [AI requests and recovery](#ai-requests-and-recovery) |
| **Community** | [Community and moderation](#community-and-moderation) · [Account data, workers and recovery](#account-data-workers-and-recovery) |
| **Operations** | [HTTP route index](#http-route-index) · [Operator and development workflows](#operator-and-development-workflows) |

---

## ENTRY, IDENTITY AND CONSENT

| Entry point | What happens | Next step or recovery |
|---|---|---|
| Home `/` | The server provides the page shell and a no-script introduction. The client resolves Firebase Auth, shows the public introduction to guests and loads the learning app for a learner. | Private views include Setup, Dashboard and Playground. Links can select these views through the `view` query parameter. |
| `/about`, `/privacy`, `/terms`, `/cookies`, `/community`, `/contact` | Visitors can read service information and follow links to sign-in, community guidance or account controls. The route provider skips Firebase and camera setup on these pages. | The site also serves robots, sitemap, social-image and `/llms.txt` responses. Canonical site configuration controls search discovery. Unknown routes have a return-home action. |
| `/login` and `/register` | Both use the age-confirmation form and Google popup. Opening the popup starts loading the learner modules. A restored sign-in enters through the Auth observer. | On a UID change the provider remounts private UI and prunes drafts belonging to other users. Auth initialization and profile preparation have retry states. |
| **Service acknowledgement** | The provider loads the Firestore module and consent UI together. After the server confirms consent, `/api/account/profile` prepares the profile and issues the access grant required for protected Firestore operations. A learner who needs to acknowledge the policy confirms its terms and minimum age before entering. | The server records the applicable policy and acceptance time in `_serviceConsents/{uid}`. Existing consent is checked again on protected operations. The guest form alone does not grant access. |
| `/account/data` and `/account/status` | An authenticated owner can open data controls before completing learner setup. The receipt page accepts a deletion credential after sign-out. | A learner with a profile or consent problem can still reach these independent account flows. |

**Language and theme** start with the preferences cookie and synchronize between tabs. Language changes affect labels and available bilingual feedback. *Learner-authored text stays in its original language.* [Route providers](../src/components/route-providers.tsx) · [Auth and bootstrap](../src/firebase/auth-provider.tsx) · [Consent UI](../src/components/service-consent.tsx) · [Preferences](../src/components/app-preferences.tsx)

## PERSONAL LEARNING

```mermaid
---
config:
  look: classic
  flowchart:
    nodeSpacing: 42
    rankSpacing: 46
    curve: basis
---
flowchart TD
    accTitle: Personal quiz and save recovery
    accDescr: The learner chooses settings, validates the topic, and completes the quiz. After feedback is requested, the client saves the attempt. It retries an uncertain save with the original data. Review leads to a retake, history, or practice.

    Setup("Choose quiz settings")
    Validate{"Topic valid?"}
    Quiz("Answer questions<br/>Request AI feedback")
    Save("Save attempt")
    Retry("Retry with the same ID")
    Result(["Review results"])
    FollowUp("History, Flashcards<br/>or Practice")

    Setup --> Validate
    Validate -->|Yes| Quiz
    Validate -.->|Revise| Setup
    Quiz --> Save
    Save -->|Saved| Result
    Save -.->|Uncertain or failed| Retry
    Retry --> Save
    Result --> FollowUp
    Result -.->|Retake| Quiz

    classDef learner fill:#E0F2FE,stroke:#0369A1,color:#082F49,stroke-width:2px;
    classDef decision fill:#EDE9FE,stroke:#6D28D9,color:#2E1065,stroke-width:2px;
    classDef saved fill:#CCFBF1,stroke:#0F766E,color:#042F2E,stroke-width:2px;
    classDef retry fill:#FEF3C7,stroke:#B45309,color:#451A03,stroke-width:2px;
    class Setup,Quiz,FollowUp learner;
    class Validate decision;
    class Save,Result saved;
    class Retry retry;
    linkStyle default stroke:#64748B,stroke-width:1.6px;
```

1. **Configure the quiz.** Setup collects the topic, optional subject and grade, question type, difficulty, count, exclusions and optional time limit. It checks the numeric settings, snapshots the form and requests academic validation. A clear interdisciplinary objective is eligible. Grade guides the examples and prerequisite knowledge. Questions supply the necessary data and any prerequisite formula the learner needs. A conflict returns a reason and a genuinely ambiguous topic prompts one clarification in Setup. The [generation instructions](TECHNICAL_DOCUMENTATION.md#ai-request-lifecycle) distinguish the cognitive level from the question format. A new attempt gets a UUID.
2. **Answer questions.** The quiz generates questions or accepts the supplied set for a retake. Quiz and Practice grade choices and numeric short answers locally. The [answer field](DESIGN.md#answer-entry-and-skill-estimates) advances across four fixed squares. Learners type an integer or decimal and submit with the button. The four characters include a single optional minus in the first position and one optional decimal point or comma between digits. Values such as `0.25` must retain their leading zero. Zero itself requires `0`. A draft may contain `-0` while the learner types a fraction. Paste, drops and Enter submission are disabled. Arena defers grading to its server. A fresh personal timer starts when generation delivers the questions. A restored attempt uses its saved start time. Expiry marks each unanswered position. Arena sends an empty string for each such position so a selected `-` remains a real choice.
3. **Finish and persist.** The quiz requests bilingual feedback with [indexed evidence](TECHNICAL_DOCUMENTATION.md#ai-request-lifecycle) for each skill. The lowest two bands receive distinct colors and limited evidence is explained below the group. A completed personal attempt can be saved even if that request fails. The session freezes the answers, configuration, language, completion time and any feedback that fits, then sends a learning-record PUT. The server validates the record and writes history, its fingerprint and the write reservation in a transaction. A matching replay returns the existing record. Changed content under the same ID conflicts.
4. **Recover and review.** An interrupted attempt can restore progress in the same tab. A checkpoint containing a finished payload takes precedence over an older question draft. Result offers answer review, copy, a retake with the same or new questions, and navigation to Dashboard. After an unsuccessful personal quiz analysis, the learner chooses Retry before a new generation starts. Arena can request its initial analysis on entry. Recovering missing AI feedback patches the saved analysis and topic labels when the combined record fits. If the analysis is too large, the result screen identifies it as *available only in this session*. The saved answers remain intact.

[Setup](../src/components/setup-view.tsx) · [Quiz](../src/components/quiz-view.tsx) · [Session and save recovery](../src/hooks/use-learning-session.ts) · [Result](../src/components/result-view.tsx)

| Learner action | Data and outcome |
|---|---|
| **Open Dashboard** | Setup schedules an idle preload only after hover or focus on Dashboard or Playground in a visible tab. Dashboard and Playground request it immediately. A live first page reads up to 50 history documents ordered by completion time. Only server-confirmed snapshots without pending writes establish a page boundary. A cached head cannot replace confirmed rows and a cache-only continuation leaves the same cursor available for retry. Only a change to ordered IDs or timestamp values, an unverifiable order or a change of source invalidates older pages on refresh. A temporary continuation failure keeps loaded rows and offers retry at the same cursor. Loss of access clears the list. The expanded row follows its attempt ID and closes if the row disappears. Charts, errors, insights and recommendations describe the loaded rows. Dashboard and profile reports keep the first five distinct bilingual recommendations per topic in newest-first order. Older attempts still contribute to error counts and skill evidence. A failed checklist save leaves prior progress intact and shows a localized error. Holding Space on a task toggles it once. |
| **Follow a recommendation** | A topic action opens the corresponding Playground tab with the selected concept. Roadmap checkmarks use owner-scoped browser storage and synchronize locally. |
| **Study flashcards** | A learner with history selects a topic and card count. Changing the display language keeps the selection by topic ID. Starting locks the topic and count through validation and generation. The server shuffles independent active-recall cards, allowing up to three consecutive cards of the same form. The deck, draft and archive use the selected topic and order. The client displays the deck and attempts to archive it under `users/{uid}/flashcards`. Flip, previous and next update the current card. The same-tab draft remembers the deck, position and side. Topics can come from loaded history without analysis. Dashboard, Flashcards and Practice prefer a translated topic, then the original label, then an identifiable subject for older records. **Retry save** reuses the original UUID, source and deck after a failed write or reload. |
| **Practise a weakness** | Practice holds the chosen topic and count fixed during validation and generation. The selected subject, grade and original topic identify a group in the current owner's loaded history, including attempts without feedback. Validation and generation include subject and grade when known. Generation can also use up to three complete missed items selected for recurrence, diversity and later corrections. Sparse or unsuitable evidence triggers concept practice. Each answer receives feedback. On the last answer, the client writes each question once, ordered answer and verdict pairs, and the score to `users/{uid}/practice`. The client and API round the percentage after scaling the number of correct answers by 100. A result of 23/40 saves and displays as 58%. The completion view follows acknowledgement. Retrying the set starts a new practice record. |
| **Ask Shark Guru** | A learner can type in chat or open it from question feedback. While a reply is pending, one additional question from feedback can wait in a cancellable queue. A further request displays a resend notice. Starting another personal quiz clears the queue, messages and unsent text. The conversation continues when the learner opens results for the same attempt. Guru reserves space for the current message and quiz summary. Within the 131,072-byte UTF-8 JSON limit it includes recent completed exchanges and quiz questions, giving priority to questions mentioned in the message and incorrect answers. To revisit an earlier exchange, enclose one exact passage in double quotes, for example “change the sign on both sides”. If it identifies one omitted exchange in the current quiz conversation and that pair fits in place of a recent pair, Guru includes the original question and reply. An oversized message stays editable. The Arena attempt withholds coaching during answering. |
| **Review a long conversation** | The chat mounts up to 60 messages plus the introduction on the oldest page. Newer pages start immediately after the last visible message, including when a late reply creates a short final page. Minimizing preserves the reading position. Display history includes local errors, while model recall uses only successful exchanges. Arena shares feedback from the current graded submission with the coach without changing rewards or persisting another attempt. |
| **Use personal notes and activity** | Quick Notes and Dashboard share `users/{uid}/notes/main`. Editing becomes available after Firestore confirms the current account’s note or its absence. Session renewal keeps the draft visible and waits for a fresh server confirmation before enabling saves. A failed subscription offers Reload notes. Saving compares the draft’s starting revision in a transaction. If another editor saved first, the draft stays open with actions to load the latest note or overwrite the conflicting revision. Closing Quick Notes discards unsaved edits. The activity calendar observes `users/{uid}/activity/main` and merges a local calendar-day entry. Both use the Firestore client under Rules. |
| **Open Profile** | The learner can save a biography, copy their UID, look up a profile by exact UID or sign out. Hover or focus on Export Report preloads the code. Opening the selector starts the history reader. Search, sort and select sessions. If a page disappears, reload it or explicitly remove unavailable selections. Generating the report captures the selected rows and releases the history listener. Preview, copy and print use those rows and retain the totals even without AI comments. Reopening the selector starts a fresh read. |
| **Start Focus Shield** | The learner opens the widget and enables tracking. Camera permission, video playback and the on-demand TensorFlow model precede the first score. Sampling pauses when the document is hidden. Minimizing detaches the video and keeps the stream for reopening. Stopping or closing releases owned tracks, timers and model resources. Permission or model failures surface in the widget. |

[History reader](../src/hooks/use-history.ts) · [Dashboard](../src/components/dashboard-view.tsx) · [Playground](../src/components/playground-view.tsx) · [Chat](../src/components/ai-chatbot.tsx) · [Report selection](../src/hooks/use-profile-report.ts) · [Focus session](../src/components/focus-tracker-session.ts)

**Review on demand.** Dashboard opens history and error details in [separate dialogs](../src/components/dashboard-history.tsx). Each displays up to 50 loaded entries at first. **Load more** inside the dialog reveals another batch from memory. The page control outside the dialog fetches older records.

### LEAVING, RETURNING AND RETRYING

| Event | Where the learner resumes |
|---|---|
| **First visit to a feature** | Its help dialog can open automatically. A browser-local flag records that the introduction has been shown. The help button opens the instructions again. |
| **Reload or leave an unfinished activity** | Quiz, Practice, Flashcards and Arena keep separate owner-scoped drafts in session storage. Reads check size, expiry and payload shape. Availability depends on storage in the same tab. Discarding a draft or signing out removes the corresponding recovery state. |
| **Resume a draft with an obsolete zero** | Reopen the first affected answer. Enter `0` for zero. Valid later answers keep their positions and return automatically when the learner advances. |
| **Resume a Quiz draft produced by an older grader** | A generated feedback field longer than 20,000 characters is cleared in the local recovery payload. The learner’s answers, score, timing and retry identity carry forward. This applies to both in-progress answers and pending saves. |
| **A history or list read fails** | The reader exposes an error and retry action. Malformed individual rows are counted and skipped. Retrying the query starts a new first page. |
| **A render fails** | Feature and route error boundaries offer recovery. Clipboard, camera and network actions handle their failures at the action that initiated them. |

[Draft storage](../src/lib/draft-storage.ts) · [Draft schemas](../src/lib/learning-drafts.ts) · [Paged reads](../src/hooks/use-paged-collection.ts) · [Feature help](../src/components/feature-help.tsx) · [Error boundary](../src/components/error-boundary.tsx)

## AI REQUESTS AND RECOVERY

The [complete system prompts](AI_PROMPTS.md) include the selected difficulty, mixed counts and language variants.

| Operation | Called from | Result consumed by the caller |
|---|---|---|
| `academic-validation` | Quiz and Arena setup, Flashcards, Practice | Accepts the topic or returns a reason to revise it. |
| `generate-questions` | Personal quiz generation and Arena creation | A question set matching the requested count and, for Mixed difficulty, the [weighted allocation](TECHNICAL_DOCUMENTATION.md#ai-request-lifecycle). Integer or decimal short-answer keys must fit the four squares. |
| `generate-flashcards` | Flashcards | Front/back pairs for the deck and archive. |
| `generate-practice` | Practice | Questions, options where applicable, numeric short-answer keys of up to four characters and explanations. |
| `short-answer-analysis` | Compatibility operation | Explains an exact numeric comparison with equivalent decimal separators. Interactive grading uses the shared comparator without a provider call. |
| `personalized-quiz-feedback` | Quiz completion and feedback recovery | English and Vietnamese topic labels, analyses, indexed mistakes, derived counts and skill estimates with server-counted question references. |
| `ai-coaching-chatbot` | Shark Guru | A direct reply, hint or explanation grounded in the current conversation and relevant quiz evidence. |

1. The client creates a generation UUID and sends the operation and input with a Firebase ID token. The creation route checks admission, parses bounded input and creates or replays an owner-bound record in `_aiGenerations`.
2. The attempt route claims the next attempt and reserves user/global quota in Firestore. For the same owner and validation input it may join an active check or reuse a qualifying positive decision. Otherwise it calls `openai/gpt-6-luna` with medium reasoning effort outside the transaction. A process-local circuit breaker rejects new provider work during cooldown. A positive validation hit still requires its own authorized, quota-charged lease. The adapter bounds the response body and validates the operation-specific output.
3. A breaker refusal before dispatch credits only the matching quota windows in the finalization transaction. Cache reuse and actual dispatches remain charged. Finalization uses the matching lease to release concurrency and persist a result, retry decision or terminal error. A retryable failure keeps the same model. The protocol allows up to three attempts with increasing retry delays.
4. If a creation response is lost, the client can replay the same creation. If an attempt response is lost, it reads status before claiming again. A status read can settle an expired lease. Cancellation becomes terminal immediately or after the active attempt settles. The generation lifetime also limits access before physical cleanup.

```mermaid
---
config:
  sequence:
    diagramMarginX: 18
    actorMargin: 48
    width: 142
    height: 46
    mirrorActors: false
    messageMargin: 36
    actorFontSize: 16
    messageFontSize: 15
---
sequenceDiagram
    accTitle: AI generation and recovery after response loss
    accDescr: The browser creates a generation and requests an attempt. The server claims it in Firestore, calls OpenRouter, and persists the result or retry decision. The browser checks the ledger through the API after a lost response.

    autonumber
    participant Browser
    participant API as Generation API
    participant Ledger as Firestore ledger
    participant Model as OpenRouter

    rect rgba(59, 130, 246, 0.10)
        Note over Browser,Ledger: Register the request
        Browser->>API: Create with a stable ID
        API->>Ledger: Create or replay
        API-->>Browser: Generation status
    end
    rect rgba(139, 92, 246, 0.12)
        Note over API,Model: Run one attempt
        Browser->>API: Request an attempt
        API->>Ledger: Claim and reserve quota
        opt Provider dispatch required
            API->>Model: Request structured output
            Model-->>API: Output or failure
        end
        API->>Ledger: Finalize with matching lease
    end
    alt Response arrives
        API-->>Browser: Result or retry status
    else Response is lost
        Browser->>API: Read status
        API->>Ledger: Read or settle expired lease
        API-->>Browser: Current status or result
    end
```

Production generation creation requires `AI_GENERATION_PROTOCOL_ENABLED=true`. The browser allows 30 seconds per request within a 120-second operation window. Each provider call has a 20-second deadline, and its Firestore lease lasts 35 seconds. These different clocks allow a client that missed an HTTP response to retrieve the server's decision.

[Operation registry](../src/ai/operation-registry.ts) · [Client recovery](../src/ai/client.ts) · [Generation store](../src/ai/generation-store.ts) · [Provider adapter](../src/ai/openrouter.ts)

## COMMUNITY AND MODERATION

| Journey | Execution and outcome |
|---|---|
| **Browse Forum** | Guests and learners can read versioned public posts and comments. Sorting and pagination query `forumPosts`. Search matches normalized spacing and Vietnamese accents within loaded titles and content. Only eligible posts need search keys. Focusing search on a multi-page list starts preparing them in short batches. **Load more** extends the search and reuses complete reaction groups. First-page content edits preserve later pages while membership and order keys stay unchanged. The signed-in learner's reaction indicators come from private owner records. Public counts and the learner's own state arrive through separate subscriptions. |
| **Publish and discuss** | A signed-in author composes a post or comment and submits it through the API. The transaction writes the canonical record and public projection, updates the parent counter where applicable and records the request receipt. Authors can edit their content. Likes express a desired state and synchronize membership, count and the owner's reaction record. |
| **Remove content** | Deleting a comment updates the affected records and parent counter. Deleting a post first removes its visible parent and records a deletion tombstone. The server then removes descendants in guarded batches. A pending deletion can resume from the owner's Forum controls. |
| **Publish an Arena exam** | A learner validates a topic and generates questions once for the creation request. The API validates the exam and commits public V2 metadata to `arenaExams` and the answer bank to `_arenaAnswerKeys`. A lost creation response can be retried with the retained request. |
| **Enter an Arena challenge** | Visitors can browse exams and the top ten rankings. Leaving Details stops the leaderboard and personal ranking listeners. Returning subscribes again and shows loading until a confirmed snapshot or error. The exam listener stays active. An authenticated participant starts an attempt. The server verifies the exam and returns prompts and a server start time. The tab saves a separate ID per exam before sending the request. An initial listener timeout offers retry after **15 seconds**. A [start or submission timeout](TECHNICAL_DOCUMENTATION.md#arena) after **30 seconds** preserves the attempt for recovery. Replaying a start preserves its clock. After a timed ranking window closes, a new request gives the learner a full practice timer without another reward opportunity. |
| **Submit an Arena attempt** | Each submitted choice must belong to the corresponding question. The [submission limit](TECHNICAL_DOCUMENTATION.md#arena) covers all 50 answers even with multibyte text. Before submission, the tab checkpoints the answers and start UUID. After a lost response, Resume replays that submission and retrieves the canonical review. If browser storage is unavailable, retry remains available in the mounted session. The server validates the session and timing, grades against the private bank, and commits the result and attempt count. Eligible first ranked completions create a private attempt, a public ranking and an owner pointer. Coins depend on score and the first eligible finisher bonus. The accepted response unlocks answer review. Authors, practice-only exams and ineligible retakes receive practice results. |
| **Report and moderate** | A signed-in learner reports a post, comment or exam with a reason. The report enters a private queue. A moderator with a current server-assigned claim opens the paginated open or hidden list and records a reason to dismiss, hide or restore. Hiding archives the source, derives a private [deletion index](ACCOUNT_OPERATIONS.md#archive-coverage) when space permits and withdraws the visible content. Restoring checks the archive, destination, parent and deletion state. An identity still awaiting removal from the snapshot blocks restoration until it is scrubbed. The report that hid the content owns its archive. Other open reports can be dismissed independently. A hidden legacy report whose archive is gone can also be dismissed. Decisions are recorded privately. |

[Forum API](../src/app/api/forum) · [Forum cleanup](../src/lib/forum-deletion.ts) · [Arena API](../src/app/api/arena) · [Leaderboard order](../src/lib/arena-leaderboard.ts) · [Moderation API](../src/app/api/community/moderation/route.ts)

<a id="account-data-workers-and-recovery"></a>

## ACCOUNT DATA, WORKERS AND RECOVERY

1. **Request.** The owner opens Account data, reviews job availability and reauthenticates with Google. Export and deletion use a request UUID. Deletion also requires explicit confirmation. The transaction records the job and, for deletion, writes the account lock and deletion journal. The UI offers a deletion receipt to save locally.
2. **Dispatch.** The server reserves delivery credits and publishes a job ID and environment to QStash. The internal endpoint verifies the signature, destination and environment. A worker claims job and global leases, processes bounded batches and checkpoints its cursor. Quota pressure can move a job to `waiting_quota`. The signed maintenance sweep revisits due work.
3. **Export.** The worker pages identity, consent, private descendants and attributable records, packages encrypted parts in private B2 storage and produces a manifest. A ready export gives its owner a 24-hour download window through the API. Each part requires sign-in within five minutes. If prompted, reauthenticate to resume the same zero-based part or the manifest. The [download controls](ACCOUNT_OPERATIONS.md) withdraw expired downloads without starting another poll. Different pages can reflect changes made during export.
4. **Delete.** The worker releases owned AI reservations, deletes private data, removes or anonymizes attributable community data, cleans export artifacts and removes Auth last. On completion it retains a time-limited tombstone, journal and minimal receipt status. Public contributions retained under a former-member identity can still contain text written by the learner.
5. **Follow status.** Owner controls poll active jobs. The independent receipt page reads a saved credential or local receipt file and sends the credential in a header. Hidden tabs suspend polling. Transient failures have bounded retries, terminal results stop polling, and explicit refresh can restart a status read. Closing the page leaves server processing under worker control.
6. **Legacy interfaces.** The scoped export route pages selected learning datasets. The legacy request route records an export/deletion request for operator review. These paths have distinct results from the worker-backed job API.

The worker advances a durable job from `queued` to `running`. A partial step checkpoints progress and returns to `queued`. Quota delays use `waiting_quota`. A completed export becomes `ready` for download, while successful deletion and backup become `completed`. Terminal processing errors become `failed`. After addressing the cause, an owner can confirm deletion again to resume the locked checkpoint with the original receipt. A status-read failure is displayed by the client independently of these stored states.

[Account controls](../src/components/account-data-controls.tsx) · [Receipt](../src/components/account-receipt.tsx) · [Polling](../src/lib/account-polling.ts) · [Job store](../src/lib/jobs/store.ts) · [Account worker](../src/lib/jobs/account-worker.ts)

## HTTP ROUTE INDEX

Paths below are relative to `/api`. Browser reads of public projections and owner learning data also use the Firebase client directly under [Firestore Rules](../firestore.rules).

| Route | Method and transition |
|---|---|
| `/account/consent` | GET reads current acknowledgement. POST records explicit acceptance. |
| `/ai/generations` | POST creates or replays a generation. |
| `/ai/generations/{generationId}` | GET reads or recovers status. DELETE requests cancellation. |
| `/ai/generations/{generationId}/attempt` | POST claims and executes an eligible attempt. |
| `/learning/{kind}/{recordId}` | PUT writes history, flashcards or practice. PATCH updates feedback for history only. |
| `/forum` | POST publishes a post. |
| `/forum/{postId}` | PATCH edits a post/comment or sets a reaction. DELETE starts or resumes post deletion. |
| `/forum/{postId}/comments` | POST adds a comment. DELETE removes the specified comment. |
| `/arena` | POST publishes an exam. |
| `/arena/{examId}/start` | POST starts or resumes a challenge. |
| `/arena/{examId}/submit` | POST grades a submission or replays its accepted result. |
| `/community/reports` | POST files a private report. |
| `/community/moderation` | GET pages a queue. POST records a moderation decision. |
| `/account/export` | POST exports one page of a scoped legacy dataset. |
| `/account/requests` | GET reads legacy requests. POST records a manual-review request. |
| `/account/jobs` | GET lists owner jobs and availability. POST requests an export or deletion. Reconfirming a failed deletion resumes its locked checkpoint. Receipt-only access shows status and directs the owner to sign in for recovery. |
| `/account/jobs/{id}` | GET reads owner status, minimal receipt status or an authorized export part. |
| `/internal/jobs` | POST accepts a signed worker delivery or maintenance tick. |

<a id="operator-and-development-workflows"></a>

## OPERATOR AND DEVELOPMENT WORKFLOWS

| Workflow | Trigger, work and completion |
|---|---|
| **Firestore retention** | A signed hourly maintenance delivery acquires a lease, rotates through expiry queries and rechecks candidates inside transactions. Firestore-only cleanup can run with retention enabled independently of B2 account jobs. With jobs configured, maintenance also handles due jobs and expired artifacts. |
| **Backup** | With account jobs and backups configured, maintenance creates a daily backup job. A timed write barrier covers Firestore traversal and Google Auth identity/claims capture. Encrypted parts and a manifest go to private storage. Successful completion and barrier release share a transaction. |
| **Isolated restore and cutover** | An operator selects a completed backup and an empty isolated target. Restore checks the manifest and parts, applies deletion history, imports retained data and identities and rebuilds community projections. Final reconciliation fences new source deletions and verifies the target. Promotion requires the source fence to remain held. Abandoning the cutover has an explicit release path. After an interrupted initial import, keep the partial target isolated and [restart on an empty target](ACCOUNT_OPERATIONS.md#backup-and-isolated-restore). See [V09 timing](VALIDATION.md#v09-recovery-time). |
| **Data migrations** | Arena migration inventories legacy exams, preserves a backup and converts eligible records to practice-only. Community migration inventories Forum projections, reactions and Arena rankings before a fenced conversion. Learning-time migration inventories legacy dates and normalizes supported values in guarded transactions. Each script checks its target and distinguishes inventory from apply. |
| **Local development and CI** | Developers use the npm lockfile and run the dev server. Each push, pull request and manual run executes the [full CI matrix](VALIDATION.md#prerequisites-and-isolation), including coverage, integration, both recovery drills, cross-engine printing, development and production browser checks, bundle budgets and dependency audit. Demo runs use Auth/Firestore emulators and deterministic AI fixtures. |
| **Operational checks and housekeeping** | Configuration preflight checks settings. AI health/smoke scripts exercise different provider checks. Storage checks use synthetic objects. Performance scripts measure route bundles, browser behavior and query workloads. Generated evidence goes to report directories. Scoped cleanup scripts inventory or remove eligible artifacts. |

`RETENTION_ENABLED` enables the Firestore maintenance path with the required queue configuration. `ACCOUNT_JOBS_ENABLED` enables account processing and retention when the required services are configured. `ACCOUNT_BACKUPS_ENABLED` adds scheduled backups to that worker. An operator must also provision the signed schedule, credentials, storage and matching Rules/indexes in the target environment.

[Account operations and restore procedure](ACCOUNT_OPERATIONS.md) · [Migration configuration](CONFIGURATION.md) · [Verification and measurement](VALIDATION.md) · [CI workflow](../.github/workflows/ci.yml) · [Script entry points](../package.json)
