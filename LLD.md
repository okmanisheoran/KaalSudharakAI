# KaalSudharak - Low-Level Design

## 1. Document overview

This document describes the implemented KaalSudharak Agent Trace Workbench and its Chrome extension.

- Project: KaalSudharak
- Package: `web`
- Web framework: React 19, TypeScript, Vite
- State management: Zustand with session persistence
- Browser extension: Chrome Manifest V3
- Primary use case: inspect, branch, replay, and diagnose agent traces
- Data mode: browser-local and ephemeral; no application database

## 2. Goals

The system provides:

1. A five-step simulated or live-model travel-agent execution.
2. A branching timeline of prompts, tool calls, model responses, and errors.
3. Editable input and output payloads for time-travel replay.
4. Controlled chaos injection for timeout, malformed JSON, and rate-limit failures.
5. Capturing of redacted JSON POST traffic from a selected browser tab.
6. Safe local presentation of captured traffic without re-sending captured requests.

## 3. Repository layout

```text
web/
  src/
    App.tsx                     Application composition and run/replay handlers
    main.tsx                    React entry point
    engine/agentSimulator.ts    Agent steps, simulation, provider calls, and replay
    store/useTraceStore.ts      Zustand trace store and session persistence
    hooks/useExtensionBridge.ts Dashboard-to-extension message bridge
    components/
      Header.tsx                Run controls and live-provider configuration
      TimelinePanel.tsx         Branch visualization and node selection
      InspectorPanel.tsx        JSON editors, chaos injection, and replay
  extension/
    manifest.json               Manifest V3 configuration
    popup.html/js/css           Per-tab recording controls
    injected.js                 Main-world fetch wrapper
    content.js                  Extension/content bridge
    dashboard_bridge.js         Dashboard window-message bridge
    service_worker.js           Routing and forwarding to dashboard tabs
  package.json                  Build and dependency scripts
  vite.config.ts                Vite and React configuration
```

## 4. System architecture

```text
Dashboard UI
  App
    Header
    TimelinePanel
    InspectorPanel
       |
       +--> useTraceStore <--> sessionStorage
       |
       +--> agentSimulator
              |
              +--> Simulated mode
              +--> OpenAI Responses API
              +--> Gemini generateContent API

Chrome extension
  Popup
    --> chrome.storage.session (per-tab recording state)
    --> chrome.scripting (inject recorder)
    --> content script
           |
           +--> injected fetch wrapper
           +--> Chrome runtime message
                   |
                   +--> service worker
                   +--> dashboard content bridge
                   +--> window.postMessage
                           |
                           +--> useExtensionBridge
                           +--> useTraceStore
```

## 5. Core web data model

### 5.1 TraceNode

Defined in `src/store/useTraceStore.ts`.

| Field | Type | Description |
|---|---|---|
| `id` | `string` | UUID or browser-extension event ID |
| `parentId` | `string \| null` | Parent node in the trace branch |
| `branchName` | `string` | `main`, `run-N`, `branch-N`, or `extension` |
| `stepIndex` | `number` | Ordered position in the agent workflow |
| `type` | enum | `prompt`, `tool_call`, `llm_response`, or `error` |
| `title` | `string` | Human-readable step name |
| `inputPayload` | `Record<string, unknown>` | Input data supplied to the step |
| `outputPayload` | `Record<string, unknown>` | Step result or error |
| `latencyMs` | `number` | Measured or simulated execution time |
| `tokens` | `number` | Provider or estimated token count |
| `status` | enum | `success`, `failed`, or `mocked` |
| `chaosInjected` | optional string | `timeout`, `malformed_json`, or `rate_limit` |

The node graph is ordered by insertion and linked by `parentId`. Branches are grouped in the UI using `branchName`.

### 5.2 Store API

`useTraceStore` exposes:

- `addNode(node)`: rejects duplicate IDs and selects the new node.
- `selectNode(id)`: selects an existing node or throws.
- `forkFromNode(...)`: creates a node copy with a new UUID and branch name.
- `injectChaos(...)`: marks a node with a simulated failure type.
- `resetSession()`: removes all nodes and selection.

The store persists only `nodes` and `selectedNodeId` under the `trace-session` key in `sessionStorage`. Trace data is cleared when the browser tab session ends.

## 6. Agent execution engine

### 6.1 Agent steps

`src/engine/agentSimulator.ts` implements this ordered workflow:

| Index | Title | Type | Responsibility |
|---|---|---|---|
| 0 | Parse User Intent | `prompt` | Extract route, date, budget, currency, and request |
| 1 | Search Flights API | `tool_call` | Generate or request flight options |
| 2 | Check Calendar Conflicts | `tool_call` | Produce selected date and conflict information |
| 3 | Validate Budget Policy | `prompt` | Compare date, currency, conflicts, and price |
| 4 | Finalize Booking | `tool_call` | Create a confirmation-only booking draft |

No flight booking or purchase is made. Final output is always a draft or blocked policy result.

### 6.2 Run execution

`runAgent(userRequest, options)`:

1. Rejects an empty request.
2. Creates `main` for the first run or `run-N` for later runs.
3. Starts with `{ request: trimmedUserRequest }`.
4. Executes steps with `executeSteps`.
5. Stores every result or error node in Zustand.
6. Merges step output into the shared context.
7. Marks the policy-validation node as `failed` when approval is false.

### 6.3 Simulated mode

In simulated mode, every step has a local implementation:

- Intent parsing uses route, ISO date, and budget/currency regexes.
- Flight options are deterministic relative to the requested budget.
- Calendar checks intentionally create mismatch data unless replay supplies corrections.
- Policy validation rejects mismatched dates, currencies, conflicts, or excess prices.
- Booking output is `ready_for_confirmation` or `blocked`.
- Each step waits 350-800 ms.
- Token usage is estimated as JSON size divided by four.

### 6.4 Live-provider mode

Live configuration is held only in module memory.

| Provider | Endpoint | Model default |
|---|---|---|
| OpenAI | `https://api.openai.com/v1/responses` | `gpt-4.1-mini` |
| Gemini | `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent` | `gemini-2.5-flash` |

For each step, the engine sends:

- The step instruction.
- The exact JSON output shape contract.
- The current accumulated context.
- A safety instruction forbidding real bookings.
- JSON-object response format configuration.

The response parser requires a valid JSON object. OpenAI and Gemini usage fields are converted into a total token count. HTTP, missing JSON text, and malformed JSON responses become failed nodes.

API keys are never written to Zustand or `sessionStorage`. Switching to simulated mode clears the in-memory key.

## 7. Replay and fork behavior

### 7.1 Fork creation

The UI sends the selected node and edited JSON to `forkFromNode`.

The new node:

- Receives a random UUID.
- Uses the selected node as `parentId`.
- Gets a new `branch-N` name.
- Reuses its step index and branch context.
- Uses the mock output when the output editor changed.
- Changes status to `mocked` for a mock-output override.

The original nodes remain unchanged.

### 7.2 Replay

`replayBranchFrom(forkId)` finds the fork node and executes downstream steps:

1. The fork payload becomes the replay context.
2. Replay continues after the selected step.
3. A new context merge occurs for each downstream node.
4. The replay remains on the fork's branch name.
5. A chaos marker on the fork step is applied before replay starts.
6. An external captured request is replayed as a mock node only; it is never re-sent.

Captured external requests are identified by:

- `node.type === "tool_call"`
- `inputPayload.method === "POST"`
- `inputPayload.url` is present
- `inputPayload.capturedAt` is present

### 7.3 Chaos injection

Chaos injection does not change provider calls immediately. It arms a failure on the selected node and creates an error node when replay reaches the selected step.

| Chaos type | Result |
|---|---|
| `timeout` | Simulated 504 Gateway Timeout |
| `malformed_json` | Simulated malformed JSON response |
| `rate_limit` | Simulated 429 Rate Limit |

The final booking step cannot be forked by the UI because no downstream step exists.

## 8. React component behavior

### 8.1 App

`App.tsx` owns temporary run, replay, prompt, mode, and notice state. It composes:

- `Header`
- `TimelinePanel`
- `InspectorPanel`
- The ephemeral-session footer

It calls the agent engine and fork/replay APIs and converts thrown errors into an alert banner.

### 8.2 Header

`Header.tsx` provides:

- Editable provider selection, API key, and model.
- Simulated/live-mode switching.
- Trace-session clearing.
- Live run action.
- Extension connection status.

The API key field is password-masked and is held only in React and engine memory.

### 8.3 TimelinePanel

`TimelinePanel.tsx`:

- Groups nodes by branch name.
- Sorts `main` first and other branches numerically.
- Displays status, latency, token state, chaos markers, and branch relationships.
- Counts nodes and error nodes.
- Disables no primary interactions except node selection.

### 8.4 InspectorPanel

`InspectorPanel.tsx`:

- Renders editable input and output JSON textareas.
- Parses both values as JSON objects before replay.
- Detects whether output differs from the original.
- Arms chaos for the selected node.
- Starts fork/replay.
- Prevents replay of the final booking node.

## 9. Browser extension design

### 9.1 Manifest

The extension uses Manifest V3 with:

- `activeTab`
- `scripting`
- `storage`
- Host permissions for local dashboard and GitHub Pages hosts

The recorder is disabled by default.

### 9.2 Recording lifecycle

1. The popup reads the active tab.
2. It restores the per-tab state from `chrome.storage.session`.
3. On enable, it injects `injected.js` in the main world and `content.js` in the isolated world.
4. `injected.js` wraps `window.fetch`.
5. `content.js` forwards validated captured events to the service worker.
6. The service worker forwards events to open KaalSudharak dashboard tabs.
7. `dashboard_bridge.js` posts events into the dashboard window.

Recording state is stored only for the current tab as `recording:<tabId>`. It is removed when the tab closes.

### 9.3 Captured trace format

Captured events contain:

| Field | Description |
|---|---|
| `id` | Generated event UUID |
| `method` | Always `POST` |
| `url` | Origin plus redacted pathname, with no query string |
| `requestBody` | Redacted request JSON or capture status |
| `responseBody` | Redacted response JSON or capture status |
| `responseStatus` | HTTP status or `null` |
| `responseOk` | Fetch response success flag |
| `latencyMs` | Measured request latency |
| `contentType` | Response or request content type |
| `networkError` | Whether fetch threw |
| `timestamp` | ISO capture timestamp |

The dashboard converts the event into a tool-call `TraceNode` in the `extension` branch.

### 9.4 Redaction rules

The main-world recorder:

- Captures only POST requests while recording.
- Limits JSON bodies to 32 KB.
- Omits non-JSON bodies.
- Limits arrays to 100 entries and objects to 100 properties.
- Limits nested objects to depth 8.
- Redacts authorization, cookie, secret, password, token, API-key, credential, session, email, phone, SSN, and private-key property names.
- Redacts bearer tokens, common API keys, private/JWT patterns, and email addresses.
- Removes URL query strings and redacts token-like path segments.
- Does not capture authorization headers.

Captured traffic is retained only in the dashboard tab's Zustand/session state. The extension itself stores no captured payloads.

## 10. Message contracts

### 10.1 Extension popup to content script

```json
{
  "type": "KAAL_SET_RECORDING",
  "enabled": true
}
```

### 10.2 Page recorder to content script

```json
{
  "source": "kaalsudharak-main-world",
  "type": "TRACE_EVENT",
  "event": {}
}
```

### 10.3 Dashboard bridge

```json
{
  "source": "kaalsudharak-extension-bridge",
  "type": "KAALSUDHARAK_TRACE_EVENT",
  "event": {},
  "sourceTabId": 123
}
```

The dashboard validates event shape and size before creating a trace node.

## 11. Error handling

- Store operations throw for missing or duplicate nodes.
- Invalid edited JSON produces an inspector error and prevents replay.
- Agent run failures are shown in the app notice banner.
- Step failures create a `failed`/`error` trace node and stop execution.
- Live-provider failures include HTTP status or provider/JSON parsing errors.
- Extension injection failures are reported in the popup.
- Captured request replay never performs network I/O.
- Duplicate extension event IDs are ignored by the dashboard store.

## 12. Security and privacy

- Live API keys exist only in memory.
- Trace data is stored in browser `sessionStorage`, not a remote database.
- Browser capture is opt-in and scoped per tab.
- Query strings and authorization headers are excluded.
- Redaction is applied before events leave the captured page.
- Network recording is disabled until the popup toggles it on.
- The extension forwards events only to configured KaalSudharak dashboard hosts.
- The dashboard rejects oversized or malformed extension events.
- Live-provider requests are sent directly from the browser to the selected provider.

Redaction is defensive and is not a substitute for secrets management or server-side logging controls.

## 13. Build and run

Install dependencies:

```powershell
cd web
npm install
```

Start the dashboard:

```powershell
npm run dev
```

Build the dashboard:

```powershell
npm run build
```

Run lint:

```powershell
npm run lint
```

Load the extension in Chrome:

1. Open `chrome://extensions`.
2. Enable Developer mode.
3. Choose **Load unpacked**.
4. Select the `web/extension` folder.
5. Open `http://localhost:5173/`.
6. Open a regular tab and enable **Record Current Tab**.

## 14. Key implementation invariants

- Every new trace node must have a unique ID.
- Every branch must reference a valid existing parent node when forked.
- Simulated and live runs use the same `TraceNode` contract.
- Replay must not mutate source nodes.
- Captured external POST requests must never be re-sent.
- The live provider key must not enter persistent storage.
- The browser extension must not capture non-JSON or non-POST traffic.
- The dashboard must remain usable without the extension or provider key.
