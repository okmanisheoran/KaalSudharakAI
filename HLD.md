# KaalSudharak - High-Level Design

## 1. Document overview

This document describes the high-level architecture and system design of KaalSudharak.

- Project: KaalSudharak
- Product: Agent Trace Workbench
- Package: `web`
- User interface: React and TypeScript single-page application
- Browser integration: Chrome Manifest V3 extension
- Execution modes: deterministic simulation and direct live-model calls
- Storage model: browser-local, ephemeral session storage

The detailed implementation is documented in [LLD.md](./LLD.md).

## 2. Business and product purpose

KaalSudharak is an observability and debugging workbench for agent-like workflows. It helps users understand how a travel-agent request moves through intent parsing, tool-like search steps, policy validation, and booking preparation.

The product provides:

- Visual trace exploration.
- Branching timelines.
- Payload inspection.
- Payload editing and replay.
- Controlled failure simulation.
- Optional capture of existing browser POST traffic.
- Optional live execution through OpenAI or Google Gemini.

The system is designed for local demonstrations and debugging. It does not provide real booking or external transaction services.

## 3. Scope

### 3.1 In scope

- Run a five-step travel-agent demonstration.
- Use either simulated data or a live provider.
- Display execution nodes and branches.
- Select a node to inspect input and output payloads.
- Fork a trace at a node.
- Modify payloads and replay downstream steps.
- Inject timeout, malformed JSON, or rate-limit failures.
- Record redacted JSON POST traffic from a selected browser tab.
- Forward captured traces to an open KaalSudharak dashboard.

### 3.2 Out of scope

- Persistent server-side trace storage.
- Multi-user accounts or authorization.
- Collaborative traces.
- Real travel inventory or availability searches.
- Ticket purchasing or real reservations.
- Server-side agent orchestration.
- A backend database or API gateway.
- Cross-device trace synchronization.
- Guaranteed production-grade redaction for all secret formats.

## 4. High-level architecture

```text
+--------------------------------------------------------------+
|                    KaalSudharak Dashboard                    |
|                                                              |
|  React SPA                                                  |
|  + Header: run, provider, clear, extension status           |
|  + Timeline: branch and node visualization                  |
|  + Inspector: payload editing and replay controls           |
|                                                              |
|  Agent Engine                 Trace State                   |
|  - Simulated workflow         - Nodes and selection          |
|  - OpenAI integration          - Branch relationships         |
|  - Gemini integration         - Session persistence          |
+--------------------+-------------------------+---------------+
                     |                         |
                     | Browser fetch /         | window messages
                     | provider APIs           |
                     v                         v
+--------------------------------+  +--------------------------+
| OpenAI / Google Gemini APIs    |  | Chrome Browser Extension |
+--------------------------------+  +--------------------------+
                                         |
                                         v
                                  Selected browser tab
                                  (opt-in POST capture)
```

The application is split into two independently deployable browser components:

1. A React/Vite dashboard.
2. A Manifest V3 Chrome extension.

## 5. Major components

| Component | Responsibility |
|---|---|
| React application | Hosts the trace workbench and user interactions |
| Header | Runs agents, configures providers, clears session, and shows connection status |
| Timeline panel | Groups nodes into branches and presents execution order |
| Inspector panel | Displays and edits payloads, arms failures, and starts replay |
| Agent engine | Executes the five-step workflow and provider calls |
| Trace store | Maintains the node graph and current selection |
| Extension popup | Controls recording for the active tab |
| Injected recorder | Wraps fetch, redacts data, and measures POST activity |
| Content bridge | Transfers validated events from page context to extension context |
| Service worker | Routes captured events to open dashboard tabs |
| Dashboard bridge | Transfers extension events into the React application |

## 6. System context

```text
User
  |
  +--> Dashboard controls
  |      |
  |      +--> Run agent
  |      +--> Inspect timeline
  |      +--> Edit payload
  |      +--> Fork/replay
  |
  +--> Chrome extension popup
         |
         +--> Enable/disable capture for active tab
         +--> Open dashboard

Dashboard
  |
  +--> Browser session storage
  +--> OpenAI or Gemini APIs
  +--> Extension window messages
```

External integrations are optional. The simulated workflow and browser dashboard continue to work without live provider credentials or the extension.

## 7. Core workflows

### 7.1 Simulated agent run

```text
User prompt
  -> Parse intent
  -> Search flight options
  -> Check calendar conflicts
  -> Validate budget policy
  -> Prepare confirmation-only booking draft
  -> Display trace branch
```

The main branch is used for the first run. Later runs receive distinct run branch names.

### 7.2 Live agent run

```text
User connects provider and key
  -> Provider selected
  -> Agent engine executes each step
  -> Browser sends JSON context directly to provider
  -> Provider JSON response is validated
  -> Node and output are added to the trace
```

Provider credentials remain in browser memory and are not persisted.

### 7.3 Fork and replay

```text
Select trace node
  -> Optionally edit input or output JSON
  -> Optionally arm chaos
  -> Create branch with a new ID
  -> Execute remaining steps
  -> Preserve original branch
  -> Display forked result
```

Replay is branch-local. The system creates a new node graph path and does not overwrite the original trace.

### 7.4 Captured browser traffic

```text
User enables recorder in extension
  -> Existing fetch calls are monitored
  -> Only POST JSON traffic is considered
  -> Sensitive data is redacted
  -> Request metadata and redacted bodies are emitted
  -> Service worker sends event to dashboard
  -> Dashboard creates an extension trace node
```

Captured POST traffic is displayed locally and is never replayed as a real network request.

## 8. Data and state model

### 8.1 Logical entities

| Entity | Description |
|---|---|
| Trace | A collection of ordered nodes across one or more branches |
| Node | A prompt, tool call, model response, or error event |
| Branch | A named execution path such as `main`, `run-N`, `branch-N`, or `extension` |
| Context | Accumulated JSON data passed between agent steps |
| Replay fork | A copied node and new downstream execution path |
| Captured event | Redacted network request/response metadata |

### 8.2 Persistence

The application intentionally uses no database.

- Agent and UI state is maintained in Zustand.
- Trace nodes and selection are persisted in browser `sessionStorage`.
- Live provider API keys are maintained only in memory.
- Extension recording toggles are stored in Chrome session storage.
- Captured payloads are not stored by the extension.

Session data is isolated by browser tab and is cleared according to browser session rules.

## 9. Execution environments

### 9.1 Dashboard environment

- React 19
- TypeScript
- Vite build and development server
- Zustand state management
- Browser session storage
- Lucide icons and GSAP-based UI dependencies

### 9.2 Extension environment

- Chrome Manifest V3
- Popup script
- Main-world fetch recorder
- Isolated-world content script
- Dashboard content bridge
- Background service worker
- Chrome tabs, scripting, and storage APIs

## 10. Integration design

### 10.1 OpenAI integration

The dashboard calls the OpenAI Responses API directly from the browser for each agent step.

The integration provides:

- Configurable API key.
- Configurable model name.
- Structured JSON response format.
- Usage-based token extraction.
- HTTP and response validation.

### 10.2 Gemini integration

The dashboard calls the Gemini `generateContent` API directly from the browser.

The integration provides:

- Configurable API key.
- Configurable model name.
- JSON response MIME type.
- Usage metadata extraction.
- HTTP and response validation.

### 10.3 Chrome extension integration

The extension communicates with the dashboard using Chrome runtime messages and same-window `window.postMessage` events.

It forwards events only to open dashboard tabs hosted on approved local or GitHub Pages hosts.

## 11. Security architecture

### 11.1 Boundary model

| Boundary | Protection |
|---|---|
| Live provider key | Browser memory only |
| Trace state | Browser session storage |
| Extension capture | Opt-in per active tab |
| External network traffic | Captured but never replayed |
| Provider request | Direct browser-to-provider communication |
| Captured payload | Key and pattern-based redaction |
| Dashboard event input | Shape, size, and status validation |

### 11.2 Privacy controls

- Recording is off by default.
- Authorization headers are not captured.
- Query strings are removed.
- JSON bodies are bounded.
- Sensitive property names are redacted.
- Common credential patterns in text are redacted.
- Captured events are forwarded only to matching dashboard hosts.
- The extension does not persist request/response payloads.

Redaction reduces exposure but is not intended to replace formal secret scanning or server-side security controls.

## 12. Reliability and fault handling

| Failure | Handling |
|---|---|
| Empty agent prompt | Reject before execution |
| Missing live-provider key | Keep the user in simulated mode or report configuration error |
| Provider HTTP failure | Create or surface a failed step |
| Invalid provider JSON | Stop execution with a parsing error node |
| Policy mismatch | Mark budget validation as failed and block booking |
| Replay JSON invalid | Prevent replay and display an inspector error |
| Extension injection blocked | Show an actionable popup error |
| Duplicate trace event | Ignore duplicate event ID |
| Oversized malformed event | Reject before storing |
| Aborted operation | Propagate abort reason and stop execution |

## 13. Scalability and capacity

The application is intended for small, interactive browser sessions rather than enterprise-scale trace ingestion.

Current scale constraints:

- Trace nodes are held in browser memory and session storage.
- Repeated runs increase the local node count.
- Captured JSON bodies are limited to 32 KB.
- Arrays and objects are capped during redaction.
- Events are forwarded to only open dashboard tabs.
- Provider request volume depends on the five-step workflow.

The architecture can later add pagination, server persistence, and a trace ingestion API without changing the core node model.

## 14. Availability

The dashboard can operate without external network integrations in simulated mode. Live provider availability depends on:

- Provider API availability.
- Valid credentials.
- Network access.
- Browser CORS and provider response behavior.

The browser extension captures only while its tab-specific recorder is enabled and Chrome permits injection.

## 15. Deployment model

### 15.1 Dashboard

The dashboard is built with Vite and can be hosted as a static application.

Development host:

```text
http://localhost:5173/
```

Production-style static output is generated by the Vite build:

```text
dist/
```

### 15.2 Extension

The extension is loaded locally through Chrome Developer mode:

1. Enable Developer mode.
2. Choose **Load unpacked**.
3. Select `web/extension`.
4. Use the popup to enable recording.

The dashboard host must be included in the extension manifest and dashboard forwarding patterns.

## 16. Operational considerations

- No database or server monitoring is required.
- API usage and provider cost are governed by the selected provider account.
- Clearing the session removes trace nodes and resets provider mode.
- Closing a tab removes browser session trace data.
- Closing a captured tab removes its recording toggle.
- Opening a dashboard on an approved host enables extension status detection.
- Operators must update manifest host patterns when adding a new dashboard host.

## 17. Extensibility

The architecture is structured for future enhancements:

- Replace the in-memory provider configuration with an authenticated backend proxy.
- Add server-side trace storage and retrieval.
- Add export of trace branches as JSON or HAR-like files.
- Add imported traces from external agent runtimes.
- Add more agent workflow types beyond travel booking.
- Add automated regression replay across a suite of payload variants.
- Add backend redaction and policy validation.
- Add authentication and team workspaces.
- Add real-time trace ingestion for distributed agents.
- Add explicit agent, tool, model, and provider telemetry schemas.

## 18. Key architectural decisions

| Decision | Rationale |
|---|---|
| Client-only SPA | Fast local demonstration without backend infrastructure |
| Zustand plus session storage | Ephemeral state and simple branching implementation |
| Separate agent engine | Isolates workflow logic from React presentation |
| Simulated default mode | Allows deterministic demonstrations without credentials |
| Direct live-provider calls | Keeps initial integration lightweight |
| Chrome extension capture | Adds external browser telemetry without a backend collector |
| Captured traffic is never replayed | Prevents unintended or duplicate external POST requests |
| Redaction before forwarding | Reduces sensitive payload exposure |
| UUID-based node IDs | Supports independent branches and duplicate-event protection |

## 19. Design constraints

- Browser sessions provide the persistence boundary.
- No confidential provider key is stored outside memory.
- Booking output must remain a draft and must not claim a real purchase.
- Replay must preserve source trace data.
- External captured requests must remain mock-only.
- The extension must remain disabled until explicitly enabled.
- The dashboard must remain functional without the extension.
- Live provider calls are direct and therefore exposed to browser security policies.

## 20. Success criteria

The system is successful if:

1. A user can run a complete five-step simulated trace.
2. The timeline identifies branches and failed nodes.
3. A user can edit a payload and replay downstream steps.
4. A user can introduce and observe controlled failures.
5. Captured traffic appears in the dashboard without re-sending it.
6. Sensitive fields are removed or redacted before forwarding.
7. Trace data remains browser-local and ephemeral.
8. The dashboard builds and runs as a static Vite application.
