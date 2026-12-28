# SYSTEM ARCHITECTURE

<strong>SHARK EMPTI · V2.2.0</strong>

[Product requirements](PRD.md) · [product architecture requirements](PRD.md#system-contracts)

The browser runs the learning interface. **Next.js** handles protected requests, **Firebase** manages identity and persistence, and **OpenRouter** provides AI assistance. The diagram shows which services communicate directly and where background work resumes.

## SYSTEM OVERVIEW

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
    accTitle: Shark Empti runtime dependencies
    accDescr: The browser uses Next.js, Firebase Auth and Firestore. Next.js uses Firebase Admin and OpenRouter. QStash delivers account work to the Next.js worker, which uses Firebase and private B2 storage.

    Browser("Browser<br/>React UI")
    App("Next.js<br/>Pages, APIs and worker")
    Firebase[("Firebase<br/>Auth and Firestore")]
    Model("OpenRouter")
    Queue("QStash")
    Storage[("Private B2 storage")]

    Browser -->|Pages and API calls| App
    Browser -->|Auth and SDK under Rules| Firebase
    App -->|Firebase Admin| Firebase
    App -->|AI attempts| Model
    App -->|Enqueue jobs| Queue
    Queue -.->|Signed delivery| App
    App -->|Encrypted artifacts| Storage

    classDef client fill:#E0F2FE,stroke:#0369A1,color:#082F49,stroke-width:2px;
    classDef server fill:#EDE9FE,stroke:#6D28D9,color:#2E1065,stroke-width:2px;
    classDef data fill:#CCFBF1,stroke:#0F766E,color:#042F2E,stroke-width:2px;
    classDef external fill:#FEF3C7,stroke:#B45309,color:#451A03,stroke-width:2px;
    class Browser client;
    class App server;
    class Firebase,Storage data;
    class Model,Queue external;
    linkStyle default stroke:#64748B,stroke-width:1.6px;
```

The root layout renders the initial theme and language from a preference cookie. The page proxy attaches the resource policy and passes the response nonce to the renderer. The route provider loads Firebase on application routes. Public information pages can render independently of Firebase. Dashboard, Playground, math rendering and Focus Shield load their feature code when needed. Focus Shield uses camera permission and bundled TensorFlow assets for inference in the browser.

[Route providers](../src/components/route-providers.tsx) · [Browser security policy](CONFIGURATION.md#browser-security-policy) · [Interface design](DESIGN.md)

<a id="data-boundaries"></a>

## IDENTITY, OWNERSHIP AND DATA BOUNDARIES

Firebase Auth provides the learner identity. After the server confirms the service acknowledgement, the profile API prepares the learner profile and issues a renewable Firestore access grant. Learning views wait for both steps. Account-data controls have a separate entry point so owners can reach them when learning setup is incomplete. Protected API operations verify Firebase ID tokens and apply the authorization and admission checks for that operation. Server-side Firebase Admin access depends on these route and transaction checks. Firestore Rules require a current server grant for authenticated SDK access and deny all direct profile writes. Public community projections remain readable without a grant.

| Data | Read path | Write boundary |
|---|---|---|
| **Learning history, flashcards and practice** | Owner-scoped Firestore reads | Authenticated APIs validate record writes and commit them with stable retry identity. Rules retain an owner deletion path subject to account barriers. |
| **Profile, notes and activity** | Firestore SDK. Profile lookup by exact UID has a restricted public shape. | Rules bound supported SDK writes. Notes compare the starting revision in a transaction. |
| **Forum and Arena** | Versioned public feed, comment, exam and ranking projections. Owner reactions and ranking pointers are private. | Server APIs update canonical records and projections. Arena answer keys and scoring stay on the server. |
| **Consent, AI ledger and account jobs** | Application API responses scoped to the caller or receipt. | Server transactions and worker leases control mutations. |
| **Preferences and unfinished work** | Preference cookie and browser storage | Language and theme synchronize across tabs. Owner-scoped session drafts support recovery in the same tab. |

[API and authorization contracts](TECHNICAL_DOCUMENTATION.md) · [Backend data map](backend.json) · [Firestore Rules](../firestore.rules)

<a id="recovery-boundaries"></a>

## WORK THAT SPANS REQUESTS

**Request ownership.** [Authenticated requests](../src/lib/authenticated-request.ts) bound token lookup, fetch and body decoding to one 30-second deadline. Arena retains the attempt UUID across retries. Forum and learning writes retain their own failure classification. The same [Forum mutation lock](../src/hooks/use-forum-mutation.ts) serializes post and comment actions in each view.

**Learning records.** [Shared question constraints](../src/ai/question-schema.ts) feed generation, drafts and persistence. [Feedback projection](../src/lib/learning-payload.ts) budgets the request independently of the stored history. Indexed mistakes and local verdicts remain tied to their original question positions. [Practice V2](TECHNICAL_DOCUMENTATION.md#data-and-storage) stores a single question list and compact answers. The tab retains the identity needed to retry an unsaved deck or resume a particular Arena exam.

| Flow | Durable record and recovery |
|---|---|
| **Learning writes** | A stable record ID and fingerprint let the client retry the same completed result after losing the response. A separate feedback update can attach analysis to a saved quiz. |
| **AI generation** | The owner-bound ledger records claims, results and retry decisions. An eligible attempt makes at most one provider call. Only equivalent academic validations for the same owner may share work within a server process. After losing an attempt response, the browser checks the ledger before claiming again. |
| **Account export or deletion** | Firestore stores the job, lease and progress cursor. QStash delivers work, and the signed maintenance schedule resumes due jobs. Deletion admission locks writes. The worker processes private data and attributable contributions, then removes Auth. The independent receipt endpoint exposes limited status. |
| **Backup and restore** | The worker reads the inventory in adaptive batches and checkpoints only consumed paths before continuing. It writes encrypted parts to private B2. Operators restore into a separate target and reconcile deletion history before promotion. Firestore-only retention can run with signed queue configuration independently of account jobs and B2. |

[Application and recovery flows](FLOW.md) · [AI request lifecycle](TECHNICAL_DOCUMENTATION.md#ai-request-lifecycle) · [Account jobs and isolated restore](ACCOUNT_OPERATIONS.md)

<a id="environments-and-evidence"></a>

## ENVIRONMENTS AND VERIFICATION

The [discovery policy](CONFIGURATION.md#public-discovery) shares the same public page inventory across the sitemap and Markdown summary. Page metadata and crawler instructions control discovery. They cannot authorize a read. The [release checks](VALIDATION.md#local-release-checks) cover this boundary and the browser credential boundary separately.

The local demo uses Firebase Auth and Firestore Emulators with a *deterministic AI fixture* for browser tests. Deployment supplies the public Firebase settings **at build time** and server credentials through the deployment environment. Account jobs use signed destinations scoped to their environment. Client code, Firestore Rules and indexes, and any required data migrations need **coordinated rollout**.

Validation covers unit and component behavior, Emulator Rules and transactions, browser flows and an Emulator export/import drill. Every CI trigger runs the full [validation matrix](VALIDATION.md#prerequisites-and-isolation). The [architecture check](../scripts/lib/architecture.mjs) follows static value imports, re-exports and literal `require` calls in `src` to reject initialization cycles. It also follows literal dynamic imports for layer and runtime boundaries. Type-only dependencies are erased. Shared code cannot depend on routes. AI and library modules cannot depend on components or hooks, except for the existing toast adapter. Browser paths cannot reach Node built-ins, Firebase Admin, `next/headers`, `next/server`, API routes or `server-only` modules. Server Components may render client entry points. Server-only paths cannot reach client entry points. **Hosted verification** covers deployed HTTP headers and live identity and AI providers. The [recovery drill](VALIDATION.md#v09-recovery-time) measures the cost of restarting an interrupted import. *The Emulator run omits hosted provisioning and transfer delays.*

[Configuration and release procedure](CONFIGURATION.md#release-procedure) · [Validation matrix](VALIDATION.md#prerequisites-and-isolation) · [Browser compatibility evidence](VALIDATION.md#optimized-build-and-browser-matrix) · [Audit register](AUDIT_REPORT.md)
