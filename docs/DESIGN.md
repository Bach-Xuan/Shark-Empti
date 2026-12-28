# INTERFACE DESIGN

<strong>SHARK EMPTI · V2.2.0</strong>

[Product requirements](PRD.md) · [learner journeys and acceptance criteria](PRD.md#journeys)

Learners should be able to change language or theme and resume an interrupted session without losing work. This guide covers **input**, **feedback**, **navigation** and **accessible reports** across the [learning flows](FLOW.md).

The [system architecture](ARCHITECTURE.md#data-boundaries) describes which data is handled in the browser and which actions cross into the backend. The [application flow guide](FLOW.md) connects UI states to their storage and recovery behavior. Both notes editors retain drafts on a save conflict and offer reload or explicit overwrite. Closing Quick Notes discards unsaved edits. Notes editing waits for a confirmed server read, Playground freezes its generation settings during validation, and Arena offers same-tab submission recovery.

## ANSWER ENTRY AND SKILL ESTIMATES

### NUMERIC INPUT

Quiz, Practice and Arena share the [numeric answer field](../src/components/numeric-answer.tsx). **Four fixed squares** share one text field, a decimal keypad on mobile and **one tab stop**.

- **Format.** A minus can appear once, only in the first square. The sign and decimal separator each take one square. Keep the zero in `-0,5` and `0.25`. Reject edits that would leave a separator without a digit before it or a misplaced minus. Preserve the typed separator. Allow one separator. Submission requires a final digit and a valid number.
- **Zero.** Only `0` can be submitted for zero. For `-0`, `00` or `0.0`, disable the button immediately. Reserve space below the squares and show the reason after a half-second pause, on blur or when all four slots are occupied. Keep the entry editable so the learner can finish `-0.5` or `-0,5`. Associate the message with the field for screen readers.
- **Editing.** A tap selects a character for replacement and typing moves the highlight automatically. On touch devices, holding the first square for half a second while the field is empty enters a minus if the keypad lacks one.
- **Submission.** The field rejects clipboard and drop events, replacement text and bulk insertion. Only the answer button submits. Enter and the fourth character leave the answer editable. The stem provides units and any rounding instruction. See the [numeric contract](TECHNICAL_DOCUMENTATION.md#ai-request-lifecycle).

### SKILL SCORES

The [skill summary](../src/components/skill-summary.tsx) pairs numeric values with labels under the radar chart and in individual results and report previews. The radar uses a **fixed 0–100 scale**.

**Colour and print.** The [two lowest bands](../src/components/score-style.ts) use rose for critical scores below 40 and amber for warnings from 40 to below 65. Both use dark text over light tints in light mode and pale text over dark tints in dark mode. Skill rows include a localized label and printed tables use bold text and the label. Quiz percentages use the same color thresholds without an evidence penalty.

**Evidence notes.** Place one localized note **after the entire group**, never on an axis or inside a score. Identify limited evidence with the count, label historical estimates and show N/A without observations. Keep measured zeros visible. Draw the radar only with all six scores. See [scoring rules](TECHNICAL_DOCUMENTATION.md#ai-request-lifecycle).

## SCREENS AND NAVIGATION

| Surface | Primary action | Design considerations |
|---|---|---|
| **Public home, About and service pages** | Understand the service and decide whether to sign in | Render readable public text, a descriptive page heading and ordinary links. Keep contact, privacy and data controls discoverable. |
| **Setup, Quiz and Result** | Choose a topic, answer questions and review feedback | Keep the active question and its answer controls together. Preserve the submitted answer during feedback, and expose a retry if saving fails. |
| **Dashboard and Playground** | Find a topic to revisit, practise or review cards | Label the scope of loaded history. Keep missing measurements distinct from zero and retain bilingual topic identity when switching views. |
| **Forum, Arena and moderation** | Discuss a topic or complete a community challenge | Show the state of the current user's reaction separately from the public count. Keep the Arena answer key private until the server accepts the submission. |
| **Profile, account data and receipt** | Review learning records or exercise data rights | Data controls have their own route. Give export, deletion confirmation and receipt status distinct labels and recovery actions. |

Login and registration enable the age confirmation once the guest form can receive input. The first check enables the Google button. Setup makes topic entry available before warming learning history. Dashboard and Playground share that history when the learner switches views. Resorting Forum posts retains the learner’s confirmed reaction indicators.

The root layout applies the initial language and theme. Navigation, route-aware providers and feature components own the transitions inside the app. See [technical documentation](TECHNICAL_DOCUMENTATION.md) and [account operations](ACCOUNT_OPERATIONS.md).

## COLOUR, TYPOGRAPHY AND SURFACES

Use the semantic tokens in [global styles](../src/app/globals.css) and their mappings in the [theme configuration](../tailwind.config.mts). Use each surface with its matching foreground.

| Token pair or family | Role |
|---|---|
| `background` / `foreground`, `card` / `card-foreground` | Page and content surfaces. Light mode uses warm neutrals. Dark mode uses cool near-black surfaces. |
| `primary` / `primary-foreground`, `secondary` / `secondary-foreground` | The orange primary identifies prominent actions. The amber secondary supports highlights. |
| `muted` / `muted-foreground`, `destructive` / `destructive-foreground` | Supporting text and error or destructive actions. Pair colour with text, an icon with an accessible name, or a state label. |
| `border`, `input`, `ring`, `chart-1` through `chart-5` | Boundaries, keyboard focus and data series. Label chart values independently of colour. |

Inter is the body face. Space Grotesk is the headline face. Both are self-hosted with Vietnamese subsets, swap during loading and fall back to system fonts. Use semantic headings and allow long Vietnamese labels to wrap. KaTeX expressions can scroll horizontally inside their own container. [Font definitions](../src/app/fonts.css)

Rounded cards, thick borders and offset shadows give buttons and panels depth. Use the shared button, card and dialog components so hover, active, disabled and keyboard-focus states remain consistent. Reserve hover effects for enhancement. Touch and keyboard users must be able to perform the same action. [UI primitives](../src/components/ui)

## LAYOUT, OVERLAYS AND PRINT

**Loading and review.** Keep the Forum, Arena and authentication loading surfaces at least one viewport high so the footer stays below the content during handoff. Dashboard creates [history and error details](../src/components/dashboard-history.tsx) only when opened. Both dialogs reveal 50 items at a time. Keep correct and incorrect answers legible on opaque green and red surfaces in both themes. Always include the answer labels and verdict icons.

**Compact labels.** Use `text-xs` for captions and short metadata. The [type scale](../tailwind.config.mts) keeps this size at **12 CSS px or larger** under the desktop root adjustment. Allow wrapping for translated labels. On mobile, match numbered radar axes to the full skill names in the same order below the chart. Keep [Dashboard charts](../src/components/dashboard-charts.tsx) paired with text summaries and place evidence notes below the relevant scores. Each [flashcard](../src/components/playground/flashcard-face.tsx) exposes only its visible side to assistive technology.

The root font is 16 px on small screens and 12.8 px from 1024 px wide. The main desktop container is capped at 80% of the viewport width. Size type and touch targets with their rendered dimensions in mind. Check narrow portrait screens, short landscape screens and long translated labels.

Profile avatars use a localized image name on the wrapper so it remains available when a photo falls back to initials. The nested image has empty alternative text to avoid a second announcement.

Keep navigation reachable while scrolling, constrain chat and Focus Shield panels within the viewport, and let long panel contents scroll. Dialogs need a readable title, an accessible close action, keyboard focus containment and focus return. Honour reduced-motion preferences for decorative animation and intentional scrolling.

On a narrow Quiz result page, stack the retake buttons and keep each touch target at least 44 CSS pixels high. Allow either translation to wrap. Use equal-width flexible buttons once the actions form a row.

Forum and Arena keep their route controls in place as data loads. Only the initial load shows placeholder cards. **Load more** keeps existing cards mounted, disables repeat requests and announces progress to screen readers. A live content edit preserves later pages when the [ordering keys](TECHNICAL_DOCUMENTATION.md) stay unchanged. Arena loads the exam editor on demand. The [Forum reaction control](../src/components/forum-reaction-button.tsx) previews the owner's pressed state, disables duplicate input and leaves totals to the confirmed public listener. A failed request restores the latest confirmed state and announces a localized error. A different account must never inherit a pending reaction.

The Profile page offers **Export Academic Report** as soon as the profile is ready. Opening it starts a fresh selection and shows loading, retry and pagination inside the dialog. A successful empty read and a search with no matches have distinct messages. Keep the empty message and selected count legible in both themes. The dialog actions wrap on narrow screens so the full Generate button remains visible. Each session row uses a labelled native checkbox with the same keyboard and pointer selection behavior. Keep the original selected count visible. If some rows disappear, announce how many remain and disable generation until the learner reloads them or explicitly keeps only the available rows. Generating the report captures those sessions so that preview, copy and print describe the same attempts even if history changes. [Report selection](../src/hooks/use-profile-report.ts)

The profile report uses a printable article under the document body. Printing hides the surrounding application, removes viewport constraints and represents chart data as labelled tables. Keep topic headings, mathematical content and long recommendations legible across page breaks. [Print implementation](../src/components/profile-print-report.tsx)

## INTERACTION AND RECOVERY

**Recovery messages.** If a large quiz was saved without its analysis, tell the learner that the answers are saved and the feedback is available only in this session. Keep a failed deck visible with **Retry save** and confirm before discarding an unacknowledged archive. A delayed Arena ranking must not block an available exam. Show a retry action for a stalled exam or ranking. When a Forum filter has no matches and more pages exist, identify the loaded scope and keep **Load more** accessible.

| State | What the learner sees and can do |
|---|---|
| **Loading** | A skeleton that follows the route layout. A stalled reader offers an explicit retry. |
| **Empty or partial** | An empty state after a successful read. Summaries and searches describe the pages already loaded. |
| **Editing or saving** | The typed draft and pending action remain visible. Prevent duplicate submissions and acknowledge a save after persistence. |
| **Error** | Describe the affected action in the active language, keep recoverable input and offer an appropriate retry. Keep credentials and provider payloads private. |
| **Recovery or completion** | Resume owner-scoped work when available. Use the original save identity after response loss. Distinguish an unavailable receipt from a temporary read failure. |

Focus Shield’s launcher stays disabled until the panel can open on the first activation. Tracking starts when the learner enables **Tracking Mode** and grants camera permission. The camera preview plays continuously between score updates. Hiding the preview keeps tracking active. Minimizing pauses sampling and keeps the camera available to resume. Closing the panel releases the camera. Show its active state, stop control and recovery message. Describe its score as experimental. AI feedback should identify what the learner can practise and acknowledge uncertainty. [Data and AI contracts](backend.json)

## REVIEWING A CHANGE

Trace one complete task with keyboard and touch, in both themes and languages. Check the visible focus indicator, accessible name, error announcement, text wrapping, loading state and recovery after failure. Exercise the affected flow on the configured browser matrix, including mobile viewport constraints. Record the engine, version, environment and result for any compatibility claim.

**Review the rendered report** in both languages. Compare chart labels with their table values and inspect page breaks in print preview. *An enabled print button confirms only that the report is ready to print.* See the [browser and device checks](VALIDATION.md#v10-browser-and-device-coverage) for the evidence to record. [Configuration](CONFIGURATION.md) describes the build environment. The [audit register](AUDIT_REPORT.md) lists open and resolved findings. See the [project overview](../README.md) for product scope.
