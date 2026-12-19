# VALIDATION GUIDE

<sub><strong>Shark Empti · v2.2.0</strong></sub>

[Product requirements](PRD.md) · [release evidence requirements](PRD.md#release-gates)

Use this guide to select checks, run them in the appropriate [environment](ARCHITECTURE.md#environments-and-evidence) and interpret the results. The [verification matrix](VERIFICATION.md) maps each [audit finding](AUDIT_REPORT.md) to its evidence.

**Evidence boundary.** A local pass applies to the **tested source and configuration**. *Deployment, live inference and physical devices require separate checks.*

<a id="local-release-checks"></a>

| On this page | Sections |
|---|---|
| **Preparation** | [Local release checks](#local-release-checks) · [Flow regression coverage](#flow-regression-coverage) · [Prerequisites and isolation](#prerequisites-and-isolation) |
| **Checks** | [Static, unit and integration checks](#static-unit-and-integration-checks) · [Optimized build and browser matrix](#optimized-build-and-browser-matrix) · [Performance and dependency checks](#performance-and-dependency-checks) |
| **Review** | [Live and operational verification](#live-and-operational-verification) · [Results and cleanup](#results-and-cleanup) |

---

## LOCAL RELEASE CHECKS

Use the [verification matrix](VERIFICATION.md) to locate the check for each audit ID. Maintenance enforces one linked row per finding, consistent register totals, working local references and links in both directions between [product requirements](PRD.md) and the Markdown guides. A link identifies evidence to inspect. It cannot establish that the corresponding deployment passed.

### BUILD AND CREDENTIAL BOUNDARY

1. Run `npm run check:configuration`, `npm run build` and `npm run check:public-build` with the release Web settings. Keep server secrets out of the output. The [scanner](../scripts/scan-public-build.mjs) requires compiled JavaScript, inspects `.next/static`, `public` and any `dist`, `build` or `out` directories, and fails on unexpected key signatures, private keys, privileged or unclassified HS256 tokens and browser SDK overrides. It decodes JWT payloads for classification only.
2. Use a separate `npm run build:demo` and run the [credential regression](../tests/e2e/credential-boundary.spec.ts) in the optimized desktop Chromium suite. The fresh browser context opens a DevTools Protocol network session. Sign-in, consent, question generation, answer submission, history and contact must all be exercised. Inspect request headers and bodies, cookies and both Web Storage areas. The contact test prevents the external mail client from opening. The application provides a `mailto:` link and has no outbound email API.
3. Check `/robots.txt`, `/llms.txt`, `/sitemap.xml`, canonical links and parseable application JSON-LD against the [discovery policy](CONFIGURATION.md#public-discovery). The local application build exposed exactly two entries in each inventory. Login, Profile, Forum, Arena and account status returned `noindex`. The independent demo smoke checks the non-indexable configuration.

The local configuration preflight, lint, typecheck, optimized HTTP smoke and 557 unit/component cases passed. A subsequent focused run passed 61 camera and session cases, including one added slow-sample regression. The two opt-in bilingual print cases ran separately in Chromium, Firefox and WebKit. The Rules and integration run passed 190 cases. The expanded 23-case AI integration suite reran 21 of those and added two checks for quota preservation during an outage and enforced retry timing. Its cases overlap the full run.

The application scan inspected 152 files including 76 browser scripts. Five matches were the configured [Firebase Web key](https://firebase.google.com/docs/projects/api-keys). No JWT or unexpected credential was detected. Source inspection found no client provider SDK override, embedded Admin key, unconditional public Firestore grant, Supabase client, Realtime Database or Firebase Storage data path. A Web storage-bucket setting alone does not establish use of Storage. Deployed policies and runtime values elsewhere require separate checks.

Across the optimized desktop suite, 21 cases passed initially and the CSP blocked the audit harness in six cases. The updated harness evaluates the local axe script through Playwright. All ten cases in the affected files and credential regression then passed with the original policy enabled. Additional optimized cases covered sign-in, quiz persistence, preferences, notes and account isolation on desktop WebKit and Firefox, mobile Chromium and mobile layouts in WebKit and Firefox. On the final demo build, [the account and quiz journey](../tests/e2e/app.spec.ts) passed again in desktop and mobile Chromium, including the new checks for both retake buttons to remain within the viewport and at least 44 CSS pixels high.

The Emulator session uses learner ID tokens. Firebase manages sign-in persistence. Same-tab recovery can contain readable learner answers in session storage for up to 24 hours. Preferences, roadmap progress and a narrowly scoped deletion-status receipt may persist in the browser. These mechanisms have separate lifetimes and permissions. The credential check does not certify that the browser retains no personal data or inspect every IndexedDB entry.

### RECOVERY AND BROWSER SCOPE

The [verification matrix](VERIFICATION.md#validation-gaps) separates **repeatable local checks** from the evidence needed to close [V09 and V10](AUDIT_REPORT.md#unresolved-findings).

#### V09 RECOVERY TIME

The [recovery fixture](../scripts/restore-recovery.ts) runs with `npm run test:recovery`. It starts with **111 encrypted parts**, **1,000 synthetic identities** and **10,000 history records**. The recorded local run took **121.398 seconds** from the injected failure through release of the deletion fence.

| Checkpoint | Expected result |
|---|---|
| **Interrupted import** | The second Auth batch fails. The partial project retains `99` identities. Reusing it fails with `APP-RESTORE-TARGET`. |
| **Fresh import** | The first deletion excludes one owner. The empty target receives `999` identities and `9,990` history records. |
| **Reconciliation** | A later deletion leaves `998` identities and `9,980` records. Both excluded owners are absent. Every retained history record belongs to a retained owner and preserves its timestamp. |
| **Identity and release** | Verify Google provider IDs and the `learner` claim before releasing the fence. The separate native Emulator export and import drill also passed. |

**Staging acceptance.** Follow the [isolated restore procedure](ACCOUNT_OPERATIONS.md#backup-and-isolated-restore). Record the dataset size, provisioning time, transfer time, quota delays and elapsed time through verified recovery. Compare that interval with the **four-hour objective**. *The local measurement excludes cloud provisioning, B2 transport, staging quotas, DNS cutover and reopening traffic.*

#### V10 BROWSER AND DEVICE COVERAGE

All four desktop and touch-viewport scenarios passed on `Chromium 96.0.4641.0` and `Firefox 96.0.1`. Both engines passed the English and Vietnamese print fixtures. A synthetic canvas stream produced a Focus Shield score and its video track ended on close.

| Checkpoint | Evidence to record for each [target version](#optimized-build-and-browser-matrix) |
|---|---|
| **Environment** | Record the browser build, release channel, operating system, device and application build. Distinguish physical hardware from an emulated viewport. |
| **Learning history** | Sign in, complete a quiz and reopen the saved attempt in Profile. Confirm that the report contains the selected session. |
| **Print** | Record whether the print control becomes available, whether preview opens and whether the output preserves tables and page breaks. Identify PDF and physical output separately. |
| **Camera** | Record permission handling, the first score after permission is granted and whether closing Focus Shield releases the camera. Identify synthetic streams explicitly. |

*Changing a user agent or viewport cannot establish native mobile support.* Keep each result tied to the browser and device actually tested.

### PERFORMANCE REVIEW

The review prioritized frequently changed quiz, coaching and Arena paths and high-impact identity, recovery and dependency boundaries. The old lock returned 39 advisory entries including 35 blocking entries. The refreshed lock returned zero active entries for 1,410 package instances. A clean install, dependency-tree check and [consumer regressions](../tests/dependency-overrides.test.ts) accompany the update. This is a registry snapshot, not a permanent assurance.

`npm run report:learning` invokes the Flashcards PUT handler with an Emulator user. Each run excludes a warm-up pair, checks 20 distinct creates and 20 replays, verifies response IDs and verifies the persisted collection size. Combining traffic admission with account checks and batching reads reduced the following local timings. The handler measurement excludes network transit to a hosted service.

| Operation | Earlier p50 / p95 (ms) | Updated p50 / p95 (ms) |
|---|---:|---:|
| **Create** | 194.45 / 220.46 | 116.08 / 128.68 |
| **Replay** | 167.47 / 182.25 | 90.62 / 101.57 |

The [query comparison](../scripts/query-comparison.mjs) alternates five pairs at each size. The table shows median latency from local Admin SDK runs.

| Documents | Full read (ms) | 50-document page (ms) |
|---:|---:|---:|
| 100 | 32.29 | 27.86 |
| 1,000 | 93.19 | 18.90 |
| 10,000 | 447.26 | 58.75 |

At 10,000 documents, the full response contained **588,891 bytes** and the page contained **2,841 bytes**. The Arena ranking query orders by score, duration and document ID before taking ten rows. Forum reaction lookups group target hashes into bounded sets. No index change was needed for the revised admission reads by document ID. Only a deployed check can establish index availability.

With dependencies held constant, the route comparison measured Arena entry scripts of 343,305 and 325,037 gzip bytes respectively. Forum changed from 348,585 to 348,583 bytes. Its principal change concerns layout stability and reaction feedback. See [performance procedures](#performance-and-dependency-checks) for comparison controls.

The final demo build, including the later camera scheduling and retake styling changes, measured **325,058** gzip bytes for Arena and **348,601** for Forum. The paired browser samples below isolate the preceding route changes. The baseline used application sources from `ada81f3` with the same installed dependencies as the candidate. The [comparison runner](../scripts/performance-comparison.mjs) exercised 60 guest navigations with empty demo data on Windows and Chromium 151 at 1280 × 800. Each route had five fresh contexts per build, each with one cold and one warm navigation. Entries show earlier → updated medians.

| Route | Cache | TTFB (ms) | LCP (ms) | Layout shift sum | Decoded script bytes |
|---|---|---:|---:|---:|---:|
| **Login** | Cold | 23.7 → 24.8 | 268 → 260 | 0.0349 → 0.0352 | 769,994 → 770,569 |
| **Login** | Warm | 19.4 → 21.1 | 220 → 212 | 0 → 0 | 769,994 → 770,569 |
| **Forum** | Cold | 31.1 → 26.7 | 844 → 232 | 0.2543 → 0.0748 | 1,568,554 → 1,569,600 |
| **Forum** | Warm | 21.2 → 21.0 | 548 → 548 | 0.0809 → 0.0022 | 1,568,554 → 1,569,600 |
| **Arena** | Cold | 19.5 → 17.0 | 240 → 284 | 0.2142 → 0.0793 | 1,554,008 → 1,495,925 |
| **Arena** | Warm | 23.6 → 24.3 | 200 → 212 | 0.0881 → 0.0022 | 1,554,008 → 1,495,925 |

Forum and Arena shifted less during initialization. Arena transferred less decoded JavaScript but recorded higher LCP in both conditions. Forum’s median input-to-two-frame time rose from 51.0 to 64.3 ms cold and 53.0 to 61.3 ms warm. This includes automation overhead. The one-second observation window and small sequential samples support local comparisons only. Field CLS, INP and device percentiles require separate measurement.

## FLOW REGRESSION COVERAGE

The following checks exercise the [application flows](FLOW.md) recorded in the audit.

| Finding | Regression checked | Local evidence |
|---|---|---|
| D45, D46 | Export redaction, moderator erasure during deletion and restore, and resuming a failed deletion with the original receipt, lock and checkpoint | [Account job integration tests](../tests/integration/account-jobs.test.ts) |
| D56, D57 | Concurrent legacy-note edits, stale-write denial, conflict recovery, and edit–close–remote update–reopen–save | [Rules emulator tests](../tests/firebase.rules.test.ts), [Quick Notes tests](../tests/quick-notes.test.tsx) and [two-tab browser test](../tests/e2e/notes.spec.ts) |
| D47 | Refusing early writes before a confirmed owner read, recovering a failed listener and rejecting an old owner’s save callback | [Notes subscription tests](../tests/notes.test.tsx) |
| D48, D54 | Enforcing backup and deletion barriers during migration, and preventing a duplicate report from restoring another report’s archive | [Community integration tests](../tests/integration/community.test.ts) |
| D49–D51, D53, D55 | Starting the personal timer after generation, bounding answer and feedback sizes, validating confidence, freezing topic selection and fitting multibyte chat context | [Quiz lifecycle](../tests/quiz-lifecycle.test.tsx), [Playground](../tests/playground.test.tsx), [AI flows](../tests/ai-flows.test.ts) |
| D52 | Losing an Arena submit response after the server commits, reloading, replaying the original answers and receiving a single recorded attempt | [Arena component tests](../tests/arena-detail.test.tsx), [browser flow](../tests/e2e/app.spec.ts) |

For D46, the [owner controls](../tests/account-job-polling.test.tsx) and [receipt view](../tests/account-receipt.test.tsx) check the recovery instructions available to each reader. For D51, [draft recovery tests](../tests/learning-drafts.test.tsx) cover the feedback size boundary in active Quiz progress and pending save payloads.

For D56 and D57, 525 unit/component tests and all 39 Firestore Rules tests passed locally. Two print cases require a separate browser configuration and were skipped in the unit run. On an optimized demo build, two desktop Chromium tabs using the same account on Home and Forum reproduced the competing edits and verified draft retention and reload against local Emulators. Deployed Rules and production clients require separate rollout verification.

The D59 chat regression checks that feedback recovery preserves an in-flight reply and that switching attempt IDs aborts pending work and ignores its late completion.

For D60, the [chat component regression](../tests/coaching-chat.test.tsx) checks the visible transcript and the next coaching payload after a change of attempt. The [personal retake browser test](../tests/e2e/coaching-chat.spec.ts) completes a quiz, chats from its results, and checks the greeting, unsent input and outgoing request on a retake. It also follows the new conversation through the second result screen. The flow passed on desktop Chromium, Firefox and WebKit using an optimized local demo build, Firebase Emulators and the AI fixture.

D58 regression coverage includes verbatim recall after eviction, chronological ordering, ambiguous and oversized matches, failed turns, and isolation after a quiz change. See the [selector tests](../tests/ai-flows.test.ts) and [chat component test](../tests/coaching-chat.test.tsx).

A local Node 24 comparison used 500 synthetic exchanges per language, 12 recent pairs, one incorrectly answered algebra question, and a unique quote from exchange 43. Measurements compare the previous selector with the updated selector on the same input, using 50 warm-ups and 1,000 alternating measurements per case. Payload size counts serialized UTF-8 JSON. Reference tokens count the system text, message bodies and prompt using `o200k_base`, excluding provider-specific framing.

| Language and request | Input bytes, before → after | Reference tokens, before → after | Median selection time (µs), before → after |
|---|---:|---:|---:|
| **English, ordinary** | 3,850 → 3,850 | 993 → 993 | 22.0 → 22.8 |
| **English, quoted** | 3,870 → 3,679 | 997 → 947 | 22.1 → 128.0 |
| **Vietnamese, ordinary** | 5,545 → 5,545 | 1,308 → 1,308 | 41.7 → 42.3 |
| **Vietnamese, quoted** | 5,552 → 5,221 | 1,310 → 1,236 | 42.2 → 91.0 |

These examples recovered a shorter exchange. A smaller byte count can still encode more tokens for other text or tokenizers. Hosted model token usage, response quality and end-to-end latency require separate verification.

The local D45–D55 verification passed 524 unit/component tests, 189 Rules/integration tests and six desktop Chromium cases covering account controls, polling and draft recovery. All six browser cases passed together on a fresh Emulator instance. The optimized demo build also passed the HTTP smoke checks and all six route bundle budgets.

Firebase Emulator tests exercise local transactions. Hosted provider delivery, deployed Rules and indexes, and the staging recovery time require environment-specific verification.

<a id="prerequisites-and-isolation"></a>

## PREREQUISITES AND ISOLATION

Run the integration and browser suites in separate Emulator invocations, as the npm scripts do. Integration tests deliberately exhaust shared request budgets. Reusing that database for a browser run can make consent return HTTP 429 before the flow under test starts.

Use Node 24 and the npm lockfile, JDK 21, and installed Playwright Chromium, Firefox and WebKit. `npm ci` reinstalls dependencies and may replace `node_modules`; **keep credentials out of test fixtures and output**. Install engines with `npx --no-install playwright install chromium firefox webkit`.

When reusing the browser runtimes already installed under this checkout's `.tools/playwright`, set `$env:PLAYWRIGHT_BROWSERS_PATH=(Resolve-Path '.tools/playwright').Path` in the test shell. The installed revisions must match the current Playwright package. Without that setting, the runner uses its standard browser-cache location and can report missing executables even when the checkout-local runtimes are present.

Integration/browser tests use Firebase Auth and Firestore Emulators under `demo-shark-empti`, with the deterministic AI fixture. App, Firestore, Auth and AI fixture normally use ports 9002, 8080, 9099 and 9098. Avoid concurrent suites on those ports. Integration requires both Emulators; browser tests permit read-only Google popup bootstrap scripts on apis.google.com. A network interruption during bootstrap can cause the popup wait to expire before the Emulator receives a sign-in request. Application data and AI fixtures stay local.

| CI trigger | Checks selected by the workflow |
|---|---|
| **Every push, pull request and manual run** | Lint, typecheck, repository contracts, build, bundle budgets, optimized HTTP smoke, performance baseline and dependency audit |
| **Ordinary branch push or pull request** | Unit/component tests with Chromium print and optimized desktop Chromium E2E using the demo services |
| Pull request changing API handlers, AI, Firebase client code, Rules tests or integration tests | Add the Rules/API integration suite. Changes to shared libraries, AI, API handlers, Firestore or Firebase configuration, scripts, workflow files, shared fixtures, dependency manifests or compiler/runtime configuration select both integration and restore. The [selector](../scripts/pr-validation.mjs) compares the test merge with its base and considers both paths of a rename. |
| Manual dispatch or push of a `v*` tag | Unit coverage, Firefox/WebKit print, Firestore Rules and API integration tests, Emulator restore drill, and the development and optimized E2E matrices |

A green PR records the checks selected for that event. For a Rules or transaction change, the targeted local evidence comes from `npm run test:integration`. For recovery changes, use `npm run test:restore`. For browser-sensitive changes, exercise the affected engines on the optimized demo. Dispatch the full workflow for release candidates. Hosted configuration, live identity providers and staging recovery timing require their own evidence.

Local selector checks cover documentation/UI changes, Firebase client code and shared backend inputs. Git fixtures also exercised a documentation-only merge and a Rules file renamed out of its original path. New shared inputs should be added to the selector when their consumers change.

CI's SHA-pinned actions run on Node 24 independently of the application runtime. See [action governance](CONFIGURATION.md#ci-action-governance) for reviewed manifests, minimum runner, supported inputs and update review. Local YAML/manifest inspection and application tests do not prove hosted runner startup, action post steps, cache or artifact service behavior.

On Windows, if JDK Unix-domain socket startup fails, select an **absent** ASCII path, without creating or deleting it, in the test process:

```powershell
if (Test-Path -LiteralPath C:\shark-emulator-no-afunix) { throw 'Choose a different absent ASCII-only socket path.' }
$previousJavaOptions=$env:JAVA_TOOL_OPTIONS
$env:JAVA_TOOL_OPTIONS='-Djdk.net.unixdomain.tmpdir=C:\shark-emulator-no-afunix'
npm run test:integration
if ($null -eq $previousJavaOptions) { Remove-Item Env:JAVA_TOOL_OPTIONS } else { $env:JAVA_TOOL_OPTIONS=$previousJavaOptions }
```

This forces the JDK socket fallback for that shell only. Restore any pre-existing `JAVA_TOOL_OPTIONS` after testing. See [local troubleshooting](CONFIGURATION.md#local-troubleshooting).

## STATIC, UNIT AND INTEGRATION CHECKS

```powershell
npm run lint
npm run typecheck
npm run check:maintenance
npm run check:configuration
npm test
npm run test:coverage
npm run test:rules
npm run test:integration
```

Lint checks project code and typecheck validates the TypeScript program. Maintenance checks declared imports, package/lock agreement, documented npm scripts, local files and Markdown section links, agreement between audit totals and the two finding tables, compiler/lint scope and ignored generated paths. Unit and component coverage uses the source set in the Vitest configuration. The integration suite exercises Rules and emulator-backed workflows. Its V8 percentages cover the AI and server API files selected in the integration configuration. V8 writes the separate reports under `coverage/`.

The configuration preflight expects a deliberately configured Web/Admin environment. It checks structure offline and is independent of demo-only tests/builds, which do not need real Admin secrets. Passing it does not verify IAM, credential validity at the provider or deployed service readiness.

Integration includes expiry-denial, renewed-quota cleanup and Firestore-only retention cases. Timestamp regressions cover canonical API writes, direct SDK write denial, three-page single-query history pagination after mixed ISO/Timestamp migration, including tied dates, retry-stable completion dates, and repeatable migration across missing parents and multiple pages. Migration tests verify dry-run isolation, preservation of original instants/content and refusal during deletion or backup barriers. Rules and integration commands start demo Emulators. Check the first failing assertion and emulator log before retrying; fixture and Emulator results are not proof that deployed Rules, indexes, IAM or production data match. See [timestamp migration](CONFIGURATION.md#timestamp-migration) before converting a remote dataset.

Learning-write regressions cover all three nested payloads, unknown fields, count/score/answer mismatches, body/record limits, concurrent replay and changed-payload conflicts, stable server timestamps, private ownership, final-token contention and consent/lock changes after admission. Feedback tests preserve history dates, answers, fingerprints and unknown legacy configuration keys. Rules test documented profile/notes/activity shapes, field boundaries, real leap dates, append-only day updates, growth limits, unknown-path denial and owner legacy reads/deletion. Component checks retain drafts after errors, bound transport retries and preserve long legacy notes/analysis for reading. Optimized browser recovery checks include two lost responses after a real commit, a locale change and reload without regeneration, plus biography writes that retain coins/creation/legacy fields. HTTP smoke verifies unauthenticated PUT/PATCH denial. These checks do not accept deployed Rules or old-tab rollout.

Migration regressions verify bounded transaction count across full pages, atomic refusal of a chunk containing a locked owner, fresh-record revalidation after scanning and interruption by a newly active backup barrier. Dry runs perform no transaction writes. A partially committed run resumes safely; local operation-count reduction is not a staging throughput or billing measurement.

Consent regressions cover denial with forged legacy preferences, obsolete/malformed acknowledgements, strict explicit acceptance, stable server timestamps on retries, status admission, deletion/backup barriers and account-data access without learning consent. Rules deny direct consent access and unacknowledged learning writes while preserving profile provisioning and owner reads. Export/deletion/restore tests cover the new private record without shifting durable job phases. Component checks cover checkbox gating, response-loss recovery, stale policy and request cancellation; the browser account-control flow additionally verifies navigation before acknowledgement. These checks do not prove a person's age or deployed rollout.

Account-status recovery regressions cover fresh request signals after timeout, four-retry exhaustion, hidden-tab pause/resume, coalesced online/focus events, quota-wait intervals, permanent denial, late/uncooperative work and unmount. Receipt checks cover Auth-to-minimal fallback, identity binding, unavailable credentials, safe headers, replacement and racing file reads. Browser fixtures inject a transient failure before real demo status responses and verify read-only recovery, terminal stop and English/Vietnamese accessibility. They do not run a real queue/provider outage or establish production recovery targets.

Forum cleanup regressions reproduce lock, maintenance and consent changes after parent visibility cutover. Guarded cleanup is tested across more than 500 descendants, missing intermediate parents, long legacy IDs, interruption between batches, finalization under a new barrier and retry. Unit checks reject foreign/malformed/duplicate inventory paths and unsupported database configuration. All returned paths are validated before transactional deletion; Emulator results do not prove deployed IAM or scale.

D41 checks cover public serializer whitelists, stored timestamps, ranking eligibility and Web Crypto reaction keys. The client now reads versioned public projections and owner-only reaction/pointer records; Rules deny canonical Forum and Arena attempt reads. Hook tests cover 30-key query chunks, server confirmation after cached snapshots, live updates, account/target changes, malformed records, timeout, unsubscribe and explicit retry. Migration tests cover read-only inventory, repeatability, unknown-data preservation, pagination, hidden archives, duplicate ranking ownership/IDs, independent public IDs, account locks, deletion journals and lease expiry/takeover. The earlier projection checkpoint passed 491 unit/component cases with two opt-in skips and 181 Rules/integration cases. Chromium and WebKit each passed the post/comment reaction test against the final demo build. Deployed migration/Rules/index and operational acceptance remain required.

The projection inventory must precede cutover. Regression fixtures include unrecognized documents, missing source records, hidden/tombstoned posts and public ranking IDs equal to owner UIDs. A blocked inventory preserves those records and stops before converting business data. Because Rules trust server-controlled version markers, the inventory and restricted privileged-writer access are operational prerequisites, not proof about a live dataset.

<a id="optimized-build-and-browser-matrix"></a>

## OPTIMIZED BUILD AND BROWSER MATRIX

On the local optimized demo, Chromium, Firefox and WebKit reloaded About with a fresh nonce and a no-store response, retained the selected language and accepted another language change after hydration. For hosted verification, request the published page twice at the same URL, compare script nonces with each response policy and inspect the CDN cache result. Check versioned script URLs separately for immutable caching.

For D61, the [policy tests](../tests/content-security-policy.test.ts) check the production, demo and development source lists. The [HTTP smoke](../scripts/production-smoke.mjs) requests About twice to check nonce rotation and inspects script tags on About, Login and 404 responses. Framework scripts and About structured data must carry the nonce for their own response. The local smoke also checks browser and edge no-store headers on those pages and immutable caching on versioned scripts. The sign-in, quiz, notes and sign-out flow passed on desktop Chromium in development and on desktop Chromium, Firefox and WebKit with local Emulators and an optimized demo build.

Chromium also produced a Focus Shield score from a simulated camera and released the video track on close. The browser blocked two capability checks when Zod tried to construct a function and a dependency in the TensorFlow bundle tried to compile WebAssembly. Both used their fallback paths. Deployed response headers, real Google sign-in and camera hardware under this policy require separate verification.

Receipt regressions cover nested key reordering, significant array order and retained legacy receipt comparison. Community integration includes more than 50 hidden and open reports, equal creation timestamps, continuation after boundary deletion, and invalid or cross-status cursors. Traffic regressions cover nine Forum/report/Arena entry points, moderator role/queue work, account job creation/list/status, malformed receipt fast rejection, final-token contention across callers, and error/replay charging without duplicate business reservations. Account read controls are tested without consent under deletion and maintenance barriers; receipt status remains available after Auth deletion and records no credential identifier. These checks do not accept deployed abuse limits, edge controls, public-identity minimization or provider capacity.

```powershell
npm run test:e2e
npm run build:demo
$env:E2E_PRODUCTION='true'
npm run test:e2e
Remove-Item Env:E2E_PRODUCTION
npm run test:production
```

Authenticated fixtures that inspect private records look up the exact generated account in the Auth Emulator. Receipt recovery seeds local storage before the first page mount so the test observes the injected failure and subsequent recovery on the same page. Forum admission checks the visible notification, retained draft and number of committed posts after retry.

The ordinary E2E command uses the development server; production mode requires `build:demo`. Its build ID records demo configuration and a source/assets/lock/configuration fingerprint. A missing, stale, non-demo or unverified artifact is rejected. Public Firebase variables are embedded at build time, so a runtime override cannot turn a production build into an isolated demo build. Rebuild after input changes.

The default Playwright matrix includes desktop Chromium, Firefox and WebKit and a touch viewport for each engine. The [desktop and mobile targets](../README.md#browser-compatibility) use the final stable releases in each minimum series. Record the full browser version, channel and platform when checking those targets. These targets are below the [Next.js baseline](https://nextjs.org/docs/architecture/supported-browsers). Touch-sized tests use Windows engines and exercise layout and trusted touch events. Native Apple and Android browsers require separate device evidence.

| Browser | Desktop release | Mobile release | Release sources |
|---|---|---|---|
| **Chrome / Chromium** | Chrome Stable 96.0.4664.110 on Windows, macOS and Linux. Chrome Extended Stable 96.0.4664.174 on Windows and macOS. | Chrome 96.0.4664.104 for Android | [Chrome Stable](https://chromereleases.googleblog.com/2021/12/) · [Chrome Extended Stable](https://chromereleases.googleblog.com/2022/01/extended-stable-channel-update-for_19.html) |
| **Safari** | Safari 15.2 (build 17612.3.6 on macOS 12.1) | Safari on iOS 15.2.1 and iPadOS 15.2.1 | [Safari 15.2](https://developer.apple.com/documentation/safari-release-notes/safari-15_2-release-notes) · [iOS and iPadOS 15.2.1](https://support.apple.com/en-us/103171) |
| **Firefox** | Firefox 96.0.3 | Firefox 96.3.1 for Android | [Firefox 96.0.3](https://www.firefox.com/en-US/firefox/96.0.3/releasenotes/) · [Firefox for Android 96.3.1](https://github.com/mozilla-mobile/fenix/releases/tag/v96.3.1) |

On the earlier optimized single-query build, 106 of the 144 E2E cases passed on the first run. The remaining 38 timed out while waiting for the Google sign-in popup during a network interruption. All 38 passed when rerun on the same build. The six historical flows at Chromium 100, Firefox 102 and Windows WebKit 15.4, 510 unit/component tests and 188 Rules/integration cases also passed locally.

For the historical matrix, install trusted matching binaries and Playwright drivers outside the application dependency graph. Supply a UTF-8 JSON object with keys `chromium`, `firefox` and `webkit` for the engines you intend to test. Each entry contains an absolute `driver` path to the playwright-core package and an absolute `executable` path. Use `--grep` to select cases when only some engines are configured. The runner checks the configured binary for Chromium 96.0, Firefox 96.0 or WebKit 15.2 before exercising language, theme, layout, sign-in, a persisted quiz and its on-demand Profile report through print readiness.

| Windows engine | Historical installation | Matching driver |
|---|---|---|
| **Chromium 96.0.4641.0** | Chromium revision 920619, executable `chrome-win/chrome.exe` | [playwright-core 1.15.1](https://www.npmjs.com/package/playwright-core/v/1.15.1) |
| **Firefox 96.0.1 with Playwright automation** | Firefox revision 1316, executable `firefox/firefox.exe` | [playwright-core 1.19.1](https://www.npmjs.com/package/playwright-core/v/1.19.1) |

On the optimized demo build at the lower targets, all four desktop and touch-viewport scenarios passed on Chromium 96.0.4641.0 and Firefox 96.0.1. The bilingual print fixtures passed on both engines. Both engines also produced a Focus Shield score with a simulated camera and released its video track on close. The supporting Windows WebKit 15.4 probe passed both quiz-to-report scenarios with `crypto.randomUUID`, `Object.hasOwn` and `Array.prototype.at` disabled. This probe covers the application fallback paths. Desktop Chrome, native Safari and Android acceptance remain open under [V10](AUDIT_REPORT.md#unresolved-findings).

Windows WebDriver probes on native Mozilla Firefox 96.0 and the final desktop patch, Firefox 96.0.3, completed language switching, Emulator sign-in, a persisted quiz and Profile report generation. Firefox 96.0.3 also produced a PDF through WebDriver, generated a Focus Shield score using a simulated camera and released the video track on close. Two regression scenarios on current Chromium covered personal learning and account isolation, and the Forum and Arena mutation flows.

Windows probes also exercised the exact Chromium engine builds 96.0.4664.110 and 96.0.4664.174 in Electron 16.0.8 and 16.2.8, respectively. Both passed language and theme changes, Firebase Emulator sign-in, quiz persistence, Profile report generation and print-media layout. Separate simulated camera probes produced a Focus Shield score and confirmed track release on both builds. These results cover the Chromium renderer inside Electron. The Google Chrome desktop applications, Safari on Apple platforms and the Android releases still require their own checks. [Electron 16.0.8](https://releases.electronjs.org/release/v16.0.8) · [Electron 16.2.8](https://releases.electronjs.org/release/v16.2.8)

Install each historical driver with its dependencies in an isolated directory. Run its browser install command using `PLAYWRIGHT_DOWNLOAD_HOST=https://cdn.playwright.dev/dbazure/download/playwright` in the installation shell if its original download host is unavailable. Safari 15.2 requires native testing on a compatible Apple device. Exercise the same sign-in, saved quiz, report and print flow there, and check the camera permission prompt and track release. A Windows WebKit port can exercise shared behavior and intentional API fallbacks. The Apple browser and device checks remain a separate acceptance gate. [Safari 15.2 availability](https://webkit.org/blog/12140/new-webkit-features-in-safari-15-2/)

```powershell
npm run build:demo
$env:BROWSER_FLOOR_CONFIG = (Resolve-Path (Join-Path $env:LOCALAPPDATA 'SharkEmpti/browser-installations.json')).Path
try {
  node node_modules/firebase-tools/lib/bin/firebase.js emulators:exec --project demo-shark-empti --only auth,firestore 'node node_modules/@playwright/test/cli.js test --grep "(chromium|firefox) minimum engine"'
} finally { Remove-Item Env:BROWSER_FLOOR_CONFIG }
```

The historical flow opens Profile using the application's navigation button and selects the quiz it just saved. A separate hard-navigation probe on Windows WebKit 15.4 recorded a cancelled emulator watch and an inspector access-control diagnostic as the outgoing document unloaded. The destination opened successfully both with and without request interception. The instrumented page received no window error or unhandled rejection event. The browser test retains its page-error assertions on the in-app flow.

Keep the machine-specific installation file in a private local directory. Windows WebKit, Chromium and Gecko results cover those engine builds. Native iOS Safari, Android browsers, permissions and camera hardware require separate device evidence. Inspect pass/fail/skip counts and traces for the exact run; a retry or isolated pass is not a stable repeated-matrix result. Current engines do not prove the exact documented minimum browser versions, physical devices, screen readers or camera permission behavior. Confirm locale/theme, responsive layouts, keyboard/focus, accessible names, reduced motion, loading/error/retry and print where relevant. Axe supplements manual accessibility review; a passing sample is not a full WCAG certification.

For a physical-camera check, open Arena on the local demo, select **Focus Shield** and enable **Tracking Mode**. Confirm that the video plays and a focus measurement appears. Keep a reference to the active video track in browser developer tools, then use **Stop camera and close** and confirm its `readyState` is `ended`. Record the browser, device, frame dimensions and track states. Run with local model assets, recording disabled and external requests blocked. On Windows, Chrome acquired the HP Wide Vision camera at 640 × 480 and released the track after local inference. Native Apple and Android devices, permission revocation and sustained use still require device testing.

Optional print verification renders the report with long Vietnamese and English fixtures.

```powershell
$env:REPORT_PRINT_BROWSER='chromium' # chrome, msedge, firefox or webkit are also supported
node node_modules/vitest/vitest.mjs run tests/report-print.browser.test.tsx
Remove-Item Env:REPORT_PRINT_BROWSER
```

With `BROWSER_FLOOR_CONFIG` set, the print tests use the configured historical engine. They render the report and locally served KaTeX fonts. The release workflow installs all three current engines, enables Chromium print during coverage and runs the bilingual fixtures in Firefox and WebKit. The push and pull-request workflow installs Chromium. Local unit runs select a browser with `REPORT_PRINT_BROWSER`. Chromium can write PDFs to `tmp/pdfs/`. Physical printers and native print dialogs need separate verification.

Production HTTP smoke checks public HTML, metadata, response headers, API authentication and the six route budgets for compressed scripts. It checks the scripts referenced by the login and registration HTML for the Firestore transport. Optimized browser tests also inspect the same-origin scripts requested during guest interaction. Both use a fingerprinted local demo build.

<a id="performance-and-dependency-checks"></a>

## PERFORMANCE AND DEPENDENCY CHECKS

| Command | Purpose and interpretation |
|---|---|
| `npm run report:bundle` | Inventory optimized entry/deferred chunks; requires a production build. |
| `npm run report:performance` | Synthetic in-process processing at multiple dataset sizes. |
| `npm run report:browser` | Guest-route cold and warm load, TTFB, lab LCP, layout shifts, script size, heap, DOM and input timing with demo Emulators. |
| `npm run report:learning` | Timed creation and idempotent replay through the Flashcards write handler. |
| `npm run report:queries` | Compare bounded/unbounded query behavior against local demo data. |
| `npm run report:comparison` | Compare two builds; set `PERFORMANCE_BASELINE_ROOT` to a compatible source/build and installed dependency graph. |
| `npm run audit:dependencies` | Query npm advisories and write `reports/dependency-audit.json`; names and versions are transmitted. High/critical advisories or registry errors fail policy; lower severities remain visible. |

For comparisons, keep Node, dependency graph, fixture data, viewport, cache state and sampling method consistent. Report sample count, font transfer and regressions. Small-sample p95 can be the largest sample; navigation load is not LCP, and CDP node counts alone do not prove a memory leak. Refresh dependency data before making current advisory claims.

### AUTHENTICATION, HISTORY, FORUM AND CAMERA MEASUREMENTS

Optimized demo builds on Windows used Chromium 151, local Auth and Firestore Emulators, the same lockfile and five fresh browser contexts per build. The baseline at `ddd489e` used 120 sessions split evenly between original ISO strings and native timestamps. The updated fixture represents those 120 sessions after conversion. The builds were measured in separate runs. Differences in small-sample wall-clock times also reflect local scheduling.

Each run signs in through the local Google popup, confirms consent, opens Setup and restores the saved Auth session in another fresh context. It watches an idle Profile for one second, opens the report and records the first selectable row. Separate navigation opens a populated Dashboard and a selectable Playground topic. The network trace counts unique delivered history documents and distinct watch targets.

| Median browser timing | Original | Updated single-query build |
|---|---:|---:|
| **First usable sign-in** | 754 ms | 633 ms |
| Sign-in control to editable Setup, including the popup | 3,184 ms | 2,691 ms |
| **Consent confirmation to editable Setup** | 1,267 ms | 1,298 ms |
| **Returning learner to editable Setup** | 1,383 ms | 1,297 ms |
| **Open report to first selectable row** | 388 ms | 398 ms |
| **Setup to populated Dashboard** | 665 ms | 727 ms |
| **Dashboard to selectable Playground topic** | 497 ms | 467 ms |

Every original Profile visit opened two watches and received 100 history documents before report selection. Every updated Profile visit received zero history documents before selection and exactly 50 documents on one watch after opening the report. The first-page delivery count fell by 50% on this fixture. Production billing depends on data, cache state and traffic.

Initial login and registration scripts fell from 481,389 to 282,758 gzip bytes (41.3%). The original guest scripts included the Firestore transport in every run. The updated scripts excluded it in every run. The root route fell from 427,792 to 395,752 bytes, and Profile fell from 517,089 to 516,757 bytes. Forum and Arena increased by 1,191 and 990 bytes. The six [route budgets](../config/bundle-budgets.json) allow 10% headroom rounded up to 1 KiB.

A separate five-pair experiment measured the effect of overlapping profile provisioning with consent checks and reusing one date formatter per report dialog. Median new sign-in fell from 3,190 to 2,898 ms, returning sign-in from 1,383 to 1,254 ms and report opening from 429 to 413 ms. Those paired samples preceded the timestamp migration.

The [report regression](../tests/profile-report.test.tsx) removes a selected session, changes live history after report generation and switches learners. It checks the captured preview and a fresh selection on reopen. The [browser regression](../tests/e2e/feedback-recovery.spec.ts) checks both themes, text contrast, visibility of the Generate button at 320 CSS pixels and keyboard focus after closing.

The [Forum regression](../tests/forum-reactions.test.tsx) uses 61 distinct post/comment targets and a duplicate. Ten rotations of the same IDs previously opened 33 listeners, closed 30 and calculated 682 hashes. The changed reader opens three, closes none during sorting and calculates 61 hashes. The original listeners continue to receive live updates. Cases for switching UID, changing targets, replacing the database, cache-only snapshots and retry exercise invalidation.

The [slow-sample regression](../tests/focus-tracker-session.test.ts) advances a controlled clock by 1,300 ms during a prediction. The previous loop immediately queued another sample with zero delay. It now waits 800 ms after completion and cancels that timer on stop. The earlier comparison below describes the removal of animation-frame polling. It is not a benchmark of the new interval.

The Focus Shield comparison uses a synthetic Chromium camera, the bundled TensorFlow model and software WebGL. After warm-up, a five-minute visible session counts processing callbacks and video frames read for inference. CDP reports CPU seconds summed across the same browser processes. Stop latency runs from activating the close control to observing the track in the ended state. These measurements cover local scheduling and resource release. Device battery life, hardware-accelerated CPU use and physical camera timing require device measurements.

| Five-minute camera session | Original scheduler | New scheduler, first run | New scheduler, repeat |
|---|---:|---:|---:|
| **Processing callbacks** | 8,975 | 372 | 372 |
| **Frames sampled for inference** | 371 | 372 | 372 |
| **Aggregate browser CPU time** | 1,196.1 s | 1,259.6 s | 1,200.1 s |
| **Close to ended track** | 3.0 ms | 2.7 ms | 2.8 ms |

The new scheduler eliminated 95.9% of polling callbacks. Both repeat runs retained the sampling cadence. Aggregate CPU use on this software-rendered setup ranged from 0.3% to 5.3% above baseline. The [session tests](../tests/focus-tracker-session.test.ts) also cover suspension and resumption, cancellation of pending work, permission loss, playback failures and tensor disposal.

The installed dependency graph passed `npm ls --all` on Node 24.22.3. TypeScript 6.0.3 falls within the installed TypeScript ESLint parser range of `>=4.8.4 <6.1.0`. The optimized HTTP smoke identifies the TensorFlow and Recharts chunks by content and excludes them from the initial scripts for all six measured routes. Dependency compatibility checks exercise the Firestore/gRPC API, CSV parsing, portable gzip archives and the Firebase CLI's ESM streaming JSON adapter. The Firebase CLI parent upgrade also retired the obsolete FTP check and override. The full lockfile inventory returned zero active advisories across 1,410 package instances after the security updates. The four locked picomatch installations use 2.3.2 or 4.0.7. The release check still blocks active high or critical findings. Refresh the inventory for each release. [Advisory withdrawal](https://github.com/advisories/GHSA-fc5q-39xc-vjpf) · [Dependency policy](../config/dependency-audit-policy.json)

<a id="live-and-operational-verification"></a>

## LIVE AND OPERATIONAL VERIFICATION

The configured Firestore project's learning-date inventory contained 58 convertible records. The backfill converted all 58, and an independent scan found 58 native timestamps, zero legacy values and zero invalid dates. Each stored instant matched its original value in the encrypted, field-only recovery snapshot. Other projects require their own inventory.

`npm run ai:health` authenticates the OpenRouter key and inspects model availability; it does not prove inference or quota. `npm run ai:smoke` invokes real quiz/chat generation and may consume quota; it does not validate the full authenticated ledger/recovery workflow. Both require the intended credentials and network.

Account export/deletion, signed queue delivery, expiry, backup and isolated restore have separate provider, permission and cost boundaries. Use the built-in `npm run jobs:storage:check` and `npm run jobs:restore` only with their explicit confirmation flags and an identified authorized target as described in [account operations](ACCOUNT_OPERATIONS.md). Verify signatures, duplicate/expired leases, interrupted delivery, ownership, download expiry and deletion journal before enabling the service. The account integration fixture interrupts Auth import after the first Firestore writes, rejects reuse of the partial target and restores on a fresh target. It admits a late source deletion, finalizes twice and checks target Auth, orphan private documents, public projections and reopening of source admission. A separate scheduler fixture verifies that five expired backups reserve no internal credits while a due deletion receives four. Hosted recovery timing and provider billing require staging evidence.

For educational evaluation, sample Vietnamese and English items by subject, difficulty and answer type. Have two reviewers independently mark factual correctness, answerability and agreement between feedback and the submitted work, then reconcile disagreements. Record the sample sizes, model IDs, failure categories and uncertainty before changing score labels. For Focus Shield, use consented, separately labelled sessions across lighting and device conditions. Split evaluation by participant, report missing predictions and compare false-positive and false-negative rates per condition. Product owners must agree on acceptable error rates before interpreting results as calibrated.

<a id="results-and-cleanup"></a>

## RESULTS AND CLEANUP

Record command, source/build fingerprint, environment, test counts, skips, failure/retry details and relevant limitations in the appropriate official release record. Exclude credentials, private data and raw provider responses. Follow [maintenance and generated artifacts](CONFIGURATION.md#maintenance-and-generated-artifacts): preview cleanup with `-- --dry-run`, retain useful evidence before removal, and remove temporary builds, results, coverage, reports, traces, screenshots and logs after review. Keep official tests, licenses, installed runtimes and credentials. Never follow linked directories when cleaning.
