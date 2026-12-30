# ACCOUNT OPERATIONS

<strong>SHARK EMPTI · V2.2.0</strong>

[Product requirements](PRD.md) · [account and recovery requirements R09–R10](PRD.md#journeys)

**Prerequisites.** Export, deletion and backup require `ACCOUNT_JOBS_ENABLED=true` and valid [server settings](CONFIGURATION.md). *Retention has its own switch.* Review the [validation evidence](VALIDATION.md) before enabling jobs and the [interface states](DESIGN.md) when investigating a learner report.

## PROVISION SEPARATE ENVIRONMENTS

1. Create a separate Firebase Spark staging project with its own Auth, Firestore, Web config and service account; use Google sign-in, restrict domains and review access. Never point Emulator fixtures at real data.
2. Create an [Upstash account](https://console.upstash.com/), verify email, enable available MFA and select QStash Free. Store its token and current/next signing keys as server secrets.
3. Create a [Backblaze account](https://www.backblaze.com/cloud-storage), verify email, enable MFA and create separate **private** staging/production B2 buckets. Confirm anonymous download is denied.
4. For each bucket, create a **non-master** [application key](https://www.backblaze.com/docs/cloud-storage-application-keys), restricted to that bucket with `listFiles`, `readFiles`, `writeFiles`, `deleteFiles`. Do not restrict its prefix: capacity inventory must include every object/version. Store ID, key and bucket ID server-side; account-wide keys are rejected.
5. Generate independent random 32-byte values for `JOB_ENCRYPTION_KEY` and `JOB_RECEIPT_SIGNING_KEY`. Encode each in base64 and keep **protected recovery copies outside the bucket**. Existing deployments can introduce receipt signing separately.
6. Set `JOB_ENVIRONMENT` and the exact HTTPS `JOBS_BASE_URL`. Configure QStash with `QSTASH_TOKEN`, `QSTASH_CURRENT_SIGNING_KEY` and `QSTASH_NEXT_SIGNING_KEY`. Account jobs also use `B2_KEY_ID`, `B2_APPLICATION_KEY` and `B2_BUCKET_ID` from the [environment template](../.env.example). Keep production credentials isolated and `ACCOUNT_BACKUPS_ENABLED=false` until restore and barrier checks pass. Leave `JOB_TRANSPORT_TEST_URL` unset outside the [local Emulator fixture](../src/lib/jobs/config.ts).
7. Deploy matching APIs, Rules/indexes to the intended project; verify IAM and READY indexes. Vercel does not deploy Firestore Rules. Enable staging backups only for an authorized synthetic drill.
8. Run `npm run jobs:storage:check -- --confirm-synthetic-remote` in the intended authorized environment: it uploads, verifies and removes synthetic encrypted object versions. Check bucket privacy separately and inspect leftovers if interrupted.
9. Create one hourly QStash POST per environment to `https://<matching-origin>/api/internal/jobs`, body `{"jobId":"maintenance","environment":"staging"}` (or production), with three retries. Verify signatures and reject altered bodies, wrong destination/environment and expired signatures.
10. Enable staging jobs, complete [acceptance checks](#acceptance-gates) and prepare a production canary; an enabled flag does not prove readiness.

## KEY ROTATION

| Purpose | Active key | Previous key |
|---|---|---|
| **Artifact encryption** | `JOB_ENCRYPTION_KEY` writes new AES-GCM parts | `JOB_PREVIOUS_ENCRYPTION_KEY` allows existing parts to be authenticated and read |
| **Receipt signing** | `JOB_RECEIPT_SIGNING_KEY` issues new receipts | `JOB_PREVIOUS_RECEIPT_SIGNING_KEY` reproduces earlier receipts when their digest matches |

Existing deployments without a signing key issue receipts using the encryption key. A retry checks the stored digest against signing keys and legacy encryption keys. A missing matching key stops reissue. An existing holder can still present the original receipt for digest verification.

1. **Inventory dependencies.** Identify retained objects, backups, in-flight jobs and deletion locks. Keep every configured key distinct. A previous signing key requires an active signing key.
2. **Coordinate the cutover.** Pause new job creation and drain workers before switching all readers and writers together. Retain the outgoing key in the matching previous slot. Verify an old download, a new download and both same-request and fresh-confirmation deletion retries.
3. **Retire only after verification.** Each purpose has one previous slot. Preserve protected recovery copies and defer another rotation until dependent artifacts and resumable jobs expire or are migrated and verified. Rotation does not rewrite existing objects.

## FREE-TIER BUDGET

[QStash Free](https://upstash.com/pricing/qstash) publishes 1,000 deliveries/day including retries. Four credits per publication cover the initial delivery plus three retries: daily allocations are 500 production, 100 staging and 192 for two hourly schedules, leaving 208 for overhead. Limits are soft, both environments share quota, and delayed retries may cross days; verify recovery bursts and reduce allocations if needed. It is not a hard cap. Queue messages contain only job ID/environment; Firestore checkpoints survive queue failure, and ordinary quota rejection moves a job to `waiting_quota`. A backup already inside its consistency window must stop if it cannot continue.

[B2](https://www.backblaze.com/cloud-storage/pricing) includes 10 GB; internal limits are 7 GB production/1 GB staging including versions. Bounded inventory stops uploads at the limit. Compressed JSON uses AES-256-GCM, a random nonce and filename as authenticated data. Compare downloaded `shark-account-N.json` with manifest `parts[].sha256`; `encryptedSha256` covers ciphertext. Parts target 2 MB; an individual encoded record/response is capped at 10 MB. Measure actual data, transactions, egress and retries; use spending alerts/lifecycle safeguards, while the application enforces download expiry.

Account controls and the public receipt poll active jobs every 12 seconds and quota waiting every 15 minutes; terminal jobs and an unavailable service with no active receipt stop automatic reads. Each status read has its own abort/deadline: 30 seconds for owner controls and 15 seconds for the public receipt, including response-body parsing. Transient network, rate and server failures permit four retries after 5, 15, 30 and 60 seconds, then pause. Permanent denials and malformed status data stop until explicit refresh. Hidden tabs suspend polling; online/visible focus can resume transient recovery with a five-second minimum start interval and no overlapping request. Recovery never creates or restarts a job.

When a newly issued receipt is held by the current controls and Auth is rejected, the UI can continue with minimal receipt-only deletion status and disable mutations. The independent public receipt page uses the saved/file credential without initializing a signed-in account. Receipt IDs are checked against returned status, and replacing a file cancels old status work and rejects slower prior file selections. An unavailable/expired receipt is distinguished from a transport failure; a transport failure does not set a job's business status to failed. Receipt identifiers remain out of URLs. These local recovery contracts do not establish provider delivery or production recovery targets.

## API AND STATE CONTRACT

The [architecture guide](ARCHITECTURE.md#recovery-boundaries) places account jobs in the application's recovery model. The [account flow](FLOW.md#account-data-workers-and-recovery) traces the owner request through dispatch, processing, status and recovery.

| Endpoint | Authorization and behavior |
|---|---|
| `POST /api/account/jobs` | Requires a Firebase ID token, a revocation check, sign-in within five minutes and a UUID. Deletion also requires `confirmDeletion: true`. Repeating a request returns its job. A confirmed failed deletion resumes the matching locked checkpoint and keeps its receipt, even with a fresh request UUID. Changing the kind for an existing UUID returns a conflict. |
| `GET /api/account/jobs` | Owner-only job list and configuration state. Enabled responses include `serverTimeMs`, the time used to filter expired jobs. |
| `GET /api/account/jobs/{id}` | Owner status remains readable with a valid session. Downloading an unexpired numeric export part requires a sign-in within five minutes. The deletion receipt permits only minimal deletion status. Downloads are proxied. |
| `POST /api/internal/jobs` | QStash signature over the raw body and exact destination, current/next signing keys and matching environment. |

**Downloading an export.** The v1 manifest lists data files starting at part 0. The button, `?part=0` and `shark-account-0.json` identify the same file. The last download is the manifest, labelled separately even after reauthentication. Compare each data file with its manifest entry before use. The [download controls](../src/components/account-data-controls.tsx) use one local timer for the next deadline, adjust for server time when available and recheck on tab return and before sending a request. No periodic read is needed solely to expire a button. The server independently checks ownership, authentication and both the job and file deadlines.

States: `queued`, `running`, `waiting_quota`, `ready`, `completed`, `failed`. Per-job/global leases fence checkpoints; duplicate deliveries cannot claim an active lease or repeat a terminal job. Cursors and stable content-addressed parts recover lost upload responses. Exports and backups process at most two steps per delivery. Deletion can advance through up to 20 steps while phases stay empty or only inspect the current job itself. The owned-record inventory distinguishes scanned documents (including query lookahead) from changed source records. The persisted progress count still tracks consumed entries. Neither counter estimates billed operations. Other populated pages or a phase that stays open end the extension, with at most one more step if it was the first. After each checkpoint the worker estimates the next step from the slowest completed step and yields if it would reach the 20-second target. Every step must acquire fresh job and worker leases. This scheduling target cannot interrupt an individual slow operation. Closing the tab only stops polling. Old `_accountRequests` remain manual-review records; the legacy learning export is not a complete account export. Each legacy `POST /api/account/export` page requires the same five-minute Firebase `auth_time` check as a part download. A token refresh alone does not renew sign-in. The download control offers Google reauthentication and resumes the selected part without creating another job.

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
    accTitle: Account job delivery and recovery
    accDescr: Account requests create a job and enqueue delivery. The maintenance schedule revisits due work. The worker verifies delivery, claims the lease, processes a batch and saves progress. Owners and deletion receipts read status through the API.

    Request("Account request<br/>Recent sign-in")
    State[("Firestore<br/>Job and cursor")]
    Sweep("Signed maintenance")
    Queue("QStash delivery")
    Work("Verify delivery<br/>Claim lease and process batch")
    Status("Check status<br/>Owner or receipt")

    Request -->|Create job| State
    Request -->|Enqueue| Queue
    Sweep -.->|Revisit due jobs| Queue
    Queue --> Work
    Work -->|Save progress| State
    Work -.->|Continue if needed| Queue
    State --> Status

    classDef client fill:#E0F2FE,stroke:#0369A1,color:#082F49,stroke-width:2px;
    classDef server fill:#EDE9FE,stroke:#6D28D9,color:#2E1065,stroke-width:2px;
    classDef data fill:#CCFBF1,stroke:#0F766E,color:#042F2E,stroke-width:2px;
    classDef delivery fill:#FEF3C7,stroke:#B45309,color:#451A03,stroke-width:2px;
    class Request,Status client;
    class Work server;
    class State data;
    class Sweep,Queue delivery;
    linkStyle default stroke:#64748B,stroke-width:1.6px;
```

Authenticated creation/list/status/download calls consume account traffic admission before body or private resource work, including invalid, missing and replayed requests. Owner read controls remain available before consent and under deletion/maintenance barriers; creation retains recent-auth and backup protection. Receipt-only status checks the 43-character base64url HMAC format before database access and uses a separate global token bucket without storing credential identifiers or depending on an Auth user. Its capacity/refill matches the global account-traffic policy; the buckets are distinct. Admission and Auth work still consume resources, so these provisional limits are not an edge abuse-control or spending guarantee. See [traffic contracts](TECHNICAL_DOCUMENTATION.md#forum-moderation-and-account-controls).

## EXPORT AND DELETION INVENTORY

Exports use paged `showMissing` traversal. Deletion queries descendant document names, including those under missing parents. Report exports omit other members’ identifiers. Moderators receive their decision metadata separately from private reporter submissions. Deletion anonymizes `decidedBy` and retains only the queue control needed to reverse an active hide when its reporter is erased. `src/lib/jobs/catalog.ts` inventories attributable Auth identity/claims, profile/private learning, Forum/Arena, answer keys/backups, rankings, AI/sessions, reports/archives, requests, attributable receipts and budgets. Exclude credentials, secrets and others’ private data. Export is paged live reading, not an atomic snapshot. Opaque legacy receipts without `ownerUid` cannot be attributed; reconcile them and rely on bounded expiry before complete self-service acceptance.

### Firestore session access

The profile API checks the current Firebase Auth record and issues a five-minute grant in `_sessionAccess/{uid}`. The client normally renews after four minutes. Rules require a valid grant, an unlocked account and a token whose `auth_time` is at least `validAfter` in Unix seconds. Account deletion removes the grant when taking the lock. Ephemeral grants are excluded from backups and restore. Expiry is enforced by Rules without a TTL service.

To revoke all active sessions for one account, run `node --conditions=react-server --env-file-if-exists=.env --import tsx scripts/revoke-sessions.ts --project=<configured-project> --uid=<user-id>` in the trusted operator environment. The default is a read-only account check. Verify the target before adding `--apply`. The command blocks protected SDK requests first, crosses the token timestamp boundary, revokes refresh tokens and verifies the Auth cutoff before releasing its own block. A failed run may leave a pending block. Retry against the same account. Never clear the pending block manually. Existing manual account blocks are preserved. Server APIs verify revocation directly in Auth and may accept an existing token until Auth confirms the change. In-flight requests and previously delivered content cannot be withdrawn.

The normal revocation path uses two Firestore writes and one transaction read. Each successful scheduled renewal shares the admission transaction, reading six documents and writing three. For one uninterrupted tab this is approximately 90 reads and 45 writes per hour before transaction retries, bootstrap, Rules checks and listener re-evaluation.

For immediate containment before a longer account suspension, an authorized operator must set `disabled` to `true` on that server-only document before disabling the account or revoking refresh tokens in Auth. Keep the block until Auth confirms the change. For reactivation, preserve the greatest previous cutoff and the first permitted sign-in second after revocation, set `validAfter` to that value, expire the old grant and clear the block together. Require a fresh sign-in. Use the same controls on a recovery target before reopening access.

Auth-only changes do not update Rules automatically. Without the Firestore block, a previously issued grant can still authorize requests until expiry. Rules do not erase data already delivered to a device. Check the [Firebase revocation guidance](https://firebase.google.com/docs/auth/admin/manage-sessions) and verify new reads, live subscriptions and writes in staging. Account data controls continue to use separately verified server requests.

### Consent records

The server-owned `_serviceConsents/{uid}` record is included in the identity export part and the legacy profile export response. Deletion removes it before deleting Auth, and backups include it. Restore suppresses consent for every UID in the merged deletion journal. This extends the existing identity/finalization phases without changing persisted catalog phase numbers. `/account/data` exposes authenticated controls without requiring profile bootstrap or renewed learning consent; account-service enablement and recent-auth confirmation still apply. Consent itself remains a self-declaration rather than independent age verification.

Learning persistence fingerprints remain inside their owner records and are exported, backed up, restored and deleted with them. New learning traffic/write budget scopes follow the existing dynamic attributable-budget catalog. Neither addition changes persisted job phase numbers. All existing account-lock documents block ordinary server and direct SDK business writes; account-data status/read controls retain their explicit exceptions. Learning APIs recheck locks, consent and maintenance inside the committing transaction.

Export processing may wait seven days. Ready exports have **24-hour download authorization**; processing objects expire after eight days. Processing failure remains visible for 24 hours. Manifest part names and plaintext hashes match downloads; encrypted object hashes cover ciphertext.

Deletion requires fresh auth and confirmation. Once writes are locked, the worker checks its lease and matching deletion lock, removes a page of owned AI generations and releases their concurrency slots in one transaction. A late AI response cannot recreate an erased generation. The following phases remove private records and reactions, anonymize retained authors and rankings, and remove prior export versions, including lost uploads. Exact public paths protect other users’ private collections. Auth is removed last. Users should review retained public writing for personal information before confirming.

<a id="archive-coverage"></a>

**Archive coverage.** Moderation and legacy Arena writers derive a private `deletionSubjectsV1` array from nested identity fields and `likedBy`. It contains a version marker and unique SHA-256 digests. Above **512 subjects**, an overflow marker includes the archive in every deletion. Archives above **850,000 serialized bytes**, including legacy fields outside the snapshot, stay unmarked to reserve document space. The derived field is excluded from owner exports and rebuilt on isolated restore.

At the start of each archive phase, the [worker](../src/lib/jobs/account-worker.ts) compares the total and marked counts at one read time. Full coverage allows a lookup by owner digest or overflow marker. These counts still scan index entries. Missing coverage or unavailable counts trigger a paged scan that reconciles derived keys and backfills eligible legacy rows under the deletion lease. Unrelated overflow and oversized rows with unchanged keys require no rewrite. The cursor preserves the query mode. Older cursors continue scanning. *Keep all archive writers on the same version.* After any out-of-band identity edit, rebuild the derived field or remove it before resuming deletions. Investigate repeated `archive-coverage-unavailable` warnings.

**Concurrent restore.** A [moderation restore](../src/app/api/community/moderation/route.ts) checks the actual snapshot against active deletion locks inside the same transaction. This covers nested identities and legacy likes even when an index is missing. A matching lock returns `409` and keeps the source hidden until the worker scrubs the snapshot. Unrelated locks do not block restoration. This prevents a restore from moving an identity behind a completed deletion phase.

Completion retains minimal hashed receipt status and an account write tombstone for seven days. The deletion journal lasts 30 days to exceed the backup window. A pending deletion lock stays active while its original job is resumable. An isolated restore omits those jobs and replaces their locks with fresh completed tombstones after applying deletion history. The receipt stays in essential browser storage or a downloadable local file. Its credential travels in a header. Key rotation and private-browsing eviction require operational verification.

Owner reaction views live in `users/{uid}/forumReactions`; private Arena pointers live in `users/{uid}/arenaRankings`. The ordinary private inventory exports and deletes both collections without changing durable job phases or cursor formats. Canonical Forum records remain private at `posts`; public metadata is projected to `forumPosts`. Canonical Arena attempts remain private; eligible public rankings use independent UUIDs. Account deletion synchronizes the public projections. An isolated application restore validates and skips backed-up public projections, then rebuilds them from journal-scrubbed canonical data; any reconstruction conflict requires review before promotion.

`npm run migrate:community -- --project=YOUR_FIREBASE_PROJECT_ID` inventories without writes. It first scans readable Forum and Arena projection paths, including orphan comments, and reports unrecognized or source-less projections; any conflict stops conversion before business data is changed. Preserve such records for operator review. Remote application additionally requires `--apply --confirm-community-privacy-migration`, explicit authorization, reviewed inventory and recovery evidence. Application holds renewable maintenance and worker fences, rechecks account locks/deletion journals, preserves conflicting unknown data and reports blocked records. Repeating a run preserves assigned public IDs and recognized reaction timestamps. A clean inventory is a prerequisite to deploying the matching API/UI, Rules and indexes together: Rules trust the version marker and the inventory alone does not prevent later privileged writes. D41 is locally resolved. Deployment acceptance still requires verification of hidden archives, older clients and deployed query behavior. No remote conversion has been performed.

<a id="retention-on-spark"></a>

## RETENTION ON SPARK

Set `RETENTION_ENABLED=true` for Firestore-only cleanup with `JOB_ENVIRONMENT`, `JOBS_BASE_URL` and QStash credentials/signing keys. It does not require B2 or enable account jobs/backups. Account jobs also enable retention. Configure the same signed hourly maintenance schedule; AI enablement alone does not schedule cleanup. Expired AI generations are denied even before physical deletion. Cleanup rechecks each expiry transactionally so renewed quota/budget records survive.

The signed hourly [sweep](../src/lib/jobs/worker.ts) rotates across eight collections, checking up to **200 candidates** in batches of **25**. Each active collection gets a turn before a busy collection uses spare capacity. The worker stops starting batches after **10 seconds**. It reads expiry fields oldest first and rechecks each candidate under the lease before deletion. At 24 successful hourly invocations, the ceiling is **4,800 candidates per day**. Renewals, time limits and missed deliveries reduce actual removals.

**Monitoring.** Inspect `_serviceState/retention` for `lastSweepAtMs`, inspected and removed counts, and `pendingCollections`. Each visited collection reports a one-row lookahead in `stats`. Its `oldestExpiredAtMs` estimates the oldest remaining expiry at query time. An unvisited collection has no sample. Configure an external alert for a heartbeat older than two hours or a rising backlog age across consecutive `retention-backlog` warnings. A lookahead does not measure the total backlog.

Job transitions, terminal records, journals and B2 cleanup retain separate bounds. Terminal queries rotate and exclude unfinished deletions. Cleanup also removes expired B2 versions and cancels stale unfinished uploads. Application expiry remains independent of physical removal. Spark uses ordinary expiry indexes in `firestore.indexes.json`. Native TTL, managed backup/restore and PITR require billing and remain excluded.

AI/session lifetime is 24 hours; request receipts seven days; export processing up to seven days and ready access 24 hours; backups seven days. Learning data remains until deletion. Monitor schedule delivery, backlog, stale leases, quota waiting and repeated safe errors. See [Firestore pricing](https://firebase.google.com/docs/firestore/pricing).

<a id="backup-and-isolated-restore"></a>

## BACKUP AND ISOLATED RESTORE

**Read budget.** The [Firestore backup worker](../src/lib/jobs/backup.ts) inventories up to **100 paths** across at most **12 pages** per checkpoint. It starts with ten document reads and adjusts subsequent batches to the remaining part budget, up to 25 at a time. Only consumed paths advance the cursor. A pending page retains its batch hint and parent tokens. Missing parents still require descendant discovery.

Monitor document reads, part count and time inside the **five-minute** maintenance window separately. The [large-record regression](../tests/backup-inventory.test.ts) measures requested reads against a fixture. Use the [restore acceptance checks](VALIDATION.md#v09-recovery-time) for hosted timing evidence.

The scheduler reserves four internal delivery credits per dispatch, covering the first send and up to three retries. The credit transaction and the worker both check the job's processing deadline. The sweep moves overdue backups and exports into terminal cleanup and gives due deletions first access to the five dispatch slots. Unfinished deletions remain eligible after the original deadline. Provider billing is measured separately. Deploy the account-job indexes alongside the scheduler. The expiry query combines two job kinds with three pending states, yielding six of the 30 disjunctions supported in Firestore Standard edition. [Firestore query limits](https://firebase.google.com/docs/firestore/query-data/queries#limits_on_or_queries)

When `ACCOUNT_BACKUPS_ENABLED=true`, an hourly sweep creates a daily encrypted backup. A five-minute write barrier blocks business writes while Firestore and Google Auth/claims are captured; its final checkpoint/release is atomic, and expiry invalidates the backup. Freeze operator changes to Auth, claims, Rules and stored data. Auth and Firestore lack a cross-service atomic Spark snapshot; assess consistency at scale.

**Inventory and checkpoints.** [Backup traversal](../src/lib/jobs/backup.ts) packs up to **12 pages** and **100 document paths** per step. It checks for descendants in groups of eight, including children of missing parent documents. Unprocessed paths drain before the next fetch. Each suspended collection retains its own page token while descendants run. Stop at **2,000 pending collections**, **100 suspended tokens** or **750,000 serialized bytes** for the cursor and artifact references. These limits bound checkpoint size. They cannot guarantee completion inside five minutes.

**Interrupted backup.** If a worker step fails after the window opens, or a delivery reservation or confirmed queue quota rejection prevents continuation, fail the backup and release only a matching maintenance barrier. Never resume a partial snapshot in a new consistency window. After an ambiguous delivery or worker loss, check the lease, barrier expiry and durable job status. Verify the completed manifest before attempting recovery. Test the actual workload and delivery budget separately from the [interrupted import fixture](VALIDATION.md#v09-recovery-time).

Backups include tagged Firestore values, Google Auth identities/claims and private controls, never passwords. Runtime leases, active maintenance state and the backup job itself are excluded. Restored outbox/jobs/budgets are not auto-resumed; reconcile them. Other Auth providers need a reviewed import strategy.

Use dedicated `RESTORE_ADMIN_PROJECT_ID`, `RESTORE_ADMIN_CLIENT_EMAIL` and `RESTORE_ADMIN_PRIVATE_KEY` values for an empty isolated target distinct from the source. The [restore script](../scripts/restore-job-backup.ts) checks that the requested target matches the configured restore project.

```powershell
npm run jobs:restore -- --job=<completed-backup-id> --target=<isolated-restore-project> --apply --confirm-isolated-empty-target
```

Keep restrictive Rules and traffic disabled throughout recovery. The initial restore verifies the encrypted parts and manifest, imports eligible identities, converts legacy learning timestamps and rebuilds public records. The backup and write window must be within the seven-day retention period. Completion binds the isolated target to the source project and backup ID.

After stopping source traffic and privileged changes, run final reconciliation while the target remains isolated. All source instances serving deletion requests must be running the admission-fence implementation.

```powershell
npm run jobs:restore -- --job=<completed-backup-id> --target=<isolated-restore-project> --finalize --apply --confirm-source-deletion-freeze
```

This step pauses new source deletion requests in the same transaction that admits them. Previously admitted pending requests can be replayed with their original request ID. It rereads both the deletion journal and account locks, removes erased identities from target Auth and private data (including orphan descendants), scrubs retained contributions and rebuilds public projections. A second target scan checks erasure and visible attribution. The command can be rerun against the same restored target. A failure after acquiring the source fence leaves it held and the target isolated. Only promote a verified target while the corresponding source fence is still held. Keep the former source offline following promotion.

If abandoning the cutover and returning traffic to the source, keep the target isolated and explicitly reopen deletion admission. Finalize again before any later promotion.

```powershell
npm run jobs:restore -- --job=<completed-backup-id> --target=<isolated-restore-project> --release-deletion-freeze --apply --confirm-reopen-source
```

For a failure during the initial Firestore or Auth import, keep the partial target isolated and run the initial restore on a fresh empty target. For the staging drill, start the clock at the interruption, include fresh-target provisioning, full reimport, reconciliation and checks of retained identities, learning data and projections, then record elapsed time, dataset size and quota delays. The **recovery point objective (RPO)** allows up to **24 hours** of data loss. The **recovery time objective (RTO)** allows **four hours** for recovery. *A recent backup alone cannot establish recovery time.* Evaluate resumable initial import if the measured recovery misses the objective. Local fixtures exercise the failure and recovery sequence. Hosted timing remains open in the [audit register](AUDIT_REPORT.md).

For a stalled deletion, inspect the private job status, last successful cursor and lease expiry. Check signed delivery history, the provider quota and the worker error code. Keep the account lock in place. For queued or quota-delayed work, restore service or capacity and let the signed worker resume the same durable job after its lease and backoff expire. For a terminal failed deletion, the owner can confirm deletion again in Account data after the cause has been addressed. Fresh Google authentication and confirmation resume the job identified by the lock. The transaction checks the job, environment, journal, restore cutover, maintenance barrier and request budget. A new browser request UUID still returns the original receipt. Inconsistent records require operator reconciliation. Verify the job, owner, matching deletion lock, journal, cursor and original error against the source inventory. Private descendants are erased in bounded name-only pages, including documents under missing parents. Earlier phase-one collection checkpoints resume against the remaining descendants. Preserve the lock and receipt. Confirm the final journal entry, private-data deletion, community anonymization and Auth removal before reporting completion. Use the receipt for user-facing status. Keep identifiers and provider diagnostics out of public incident notes.

<a id="acceptance-gates"></a>

## ACCEPTANCE GATES

Run `npm run test:recovery` separately from other Emulator tasks. The [recovery fixture](../scripts/restore-recovery.ts) uses synthetic encrypted parts in memory, interrupts the second Auth batch, rejects reuse of the partial target and starts again on an empty project. It verifies Google provider identity, custom claims, history timestamps and deletions on both sides of the import. See [local checkpoints and timing](VALIDATION.md#v09-recovery-time) and [V09](AUDIT_REPORT.md#unresolved-findings). The separate `npm run test:restore` command exercises the native Emulator export and import format.

Check authentication, queue recovery, export, deletion, expiry and isolated restore with a newer deletion. Measure quotas using synthetic data. See [validation](VALIDATION.md#live-and-operational-verification) and [audit](AUDIT_REPORT.md).
