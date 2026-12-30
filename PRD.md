# KaalSudharak - Product Requirements Document

## 1. Document overview

- Product: KaalSudharak - Agent Trace Workbench
- Package: `web`
- Product type: Browser-based agent observability and debugging tool
- Primary interfaces: React web dashboard and Chrome Manifest V3 extension
- Status: Implemented prototype
- Related documents:
  - [HLD.md](./HLD.md) - system architecture
  - [LLD.md](./LLD.md) - implementation design

## 2. Problem statement

Agent workflows are difficult to debug because failures may occur across prompts, model calls, tool calls, policy checks, and downstream transformations. Inspecting logs after an execution does not provide an easy way to compare alternatives or safely replay a scenario.

Teams and individual developers need a local workbench that can:

- Visualize agent execution step by step.
- Compare alternative execution branches.
- Inspect and edit intermediate inputs and outputs.
- Replay a scenario from a selected point.
- Introduce controlled failures.
- Capture relevant browser activity without sending it to a new database or re-executing captured requests.

## 3. Product goal

Provide a browser-local agent observability workbench that makes travel-agent execution understandable, reproducible, and safe to experiment with.

The product should demonstrate agent tracing and time-travel debugging without requiring a backend, real travel inventory, real credentials beyond optional model-provider keys, or real booking access.

## 4. Target users

### 4.1 Primary users

- Software engineers debugging agent and tool-call workflows.
- AI application developers evaluating prompt and context changes.
- QA engineers testing success, policy, and failure scenarios.
- Technical demo presenters who need a repeatable agent demonstration.

### 4.2 Secondary users

- Product managers reviewing agent behavior.
- Security-conscious users exploring browser request capture.
- Learners studying agent observability concepts.

## 5. Core use cases

### UC-1: Run a simulated agent

The user enters a travel request and starts the demo agent.

The system executes:

1. Parse User Intent
2. Search Flights API
3. Check Calendar Conflicts
4. Validate Budget Policy
5. Finalize Booking

The resulting nodes appear in the main timeline.

### UC-2: Run a live-model agent

The user configures an OpenAI or Gemini provider and API key, then runs the demo.

The system sends each step's instruction and accumulated context to the selected provider and records the JSON result.

### UC-3: Inspect a trace

The user selects a timeline node and sees:

- Branch name
- Step title
- Status
- Latency
- Token count
- Node type
- Input payload
- Output payload

### UC-4: Fork a trace

The user edits a selected node's input or output and creates a replay branch.

The system:

- Preserves original nodes.
- Creates a new branch.
- Stores the edited payload on the fork node.
- Executes downstream steps.

### UC-5: Inject chaos

The user selects timeout, malformed JSON, or rate-limit behavior and arms it on a node.

When replay reaches the selected step, the system creates a failed error node.

### UC-6: Capture browser traffic

The user enables the Chrome extension for the active tab.

The extension records redacted JSON POST requests and forwards them to an open KaalSudharak dashboard.

The captured request is represented as an extension timeline node and may be inspected or mock-forked. It is never re-sent.

### UC-7: Clear a session

The user clears the active session.

The system removes nodes and selection, clears the live-provider configuration, and returns to simulated mode.

## 6. Product principles

1. Demonstrations must not make real bookings.
2. Original traces remain unchanged during replay.
3. Live provider keys remain ephemeral.
4. External captured requests are never re-executed.
5. Recording is opt-in and tab-scoped.
6. Browser-local data requires no application database.
7. Simulated mode works without credentials.
8. Malformed or oversized inputs must fail visibly.
9. JSON payload changes must be explicit and validated.
10. Safety and privacy should be visible in the interface.

## 7. Functional requirements

### FR-1: Demo prompt

- The dashboard must provide an editable travel prompt.
- The default prompt must demonstrate an origin, destination, date, and budget.
- The prompt must execute when the Run Demo Agent button is selected.
- Pressing Enter in the prompt field must start a run when no run is active.
- Empty prompts must be rejected with a visible error.

### FR-2: Simulated agent execution

- The system must execute five ordered steps.
- Simulated steps must return valid JSON objects.
- Simulated flight search must generate three flight options.
- The selected flight must be the first generated option.
- Calendar output must include selected date, currency, conflicts, notes, and hallucinated fields.
- Budget validation must detect mismatched date, mismatched currency, conflicts, and over-budget prices.
- Booking output must remain ready-for-confirmation or blocked and must never represent a real purchase.

### FR-3: Live agent execution

- The user must be able to select OpenAI or Gemini.
- OpenAI must use a configurable model, defaulting to `gpt-4.1-mini`.
- Gemini must use a configurable model, defaulting to `gemini-2.5-flash`.
- Live mode must reject an empty API key.
- Each live step must receive the current accumulated JSON context.
- Provider responses must be validated as JSON objects.
- Provider HTTP errors must be surfaced.
- Provider keys must not be written to persistent application state.

### FR-4: Trace node model

The system must represent each step with:

- Unique ID
- Parent ID
- Branch name
- Step index
- Node type
- Title
- Input payload
- Output payload
- Latency
- Token count
- Status
- Optional chaos type

Each node must be selectable in the timeline.

### FR-5: Timeline visualization

- Nodes must be grouped by branch.
- The main branch must be shown before other branches.
- Each branch must show its node count.
- The UI must show node status and latency.
- The UI must show an error count when errors exist.
- Selecting a node must update the inspector.
- Branches must distinguish successful, failed, and mocked nodes.

### FR-6: Payload inspection

- The inspector must show input JSON.
- The inspector must show output JSON.
- JSON must be displayed in a readable formatted form.
- The inspector must show node metadata.
- The inspector must show the selected branch name.
- Selecting a different node must update the editor values.

### FR-7: Fork and replay

- The inspector must validate input as a JSON object.
- The inspector must validate output as a JSON object.
- Edited input must be used when replaying.
- Edited output must be applied as a mock override.
- Forked nodes must receive a new UUID.
- Forked nodes must reference the source node as parent.
- Forked nodes must use a new branch name.
- Replay must execute only downstream steps.
- The original trace must remain unchanged.
- External captured POST nodes must support mock replay only.
- The final booking step must not offer downstream replay.

### FR-8: Chaos injection

- The UI must offer timeout, malformed JSON, and rate-limit options.
- The selected chaos type must be attached to the node.
- Replay must create a visible failed/error node when chaos activates.
- Chaos must not mutate the provider request before replay unless the replay rule is selected.
- A visual marker must identify chaos-affected nodes.

### FR-9: Session persistence

- Nodes and the selected node ID must persist in browser session storage.
- Persistence must not include live API keys.
- Clearing the session must remove nodes and selection.
- Clearing the session must return the agent to simulated mode.
- Session trace data must remain local to the browser tab.

### FR-10: Chrome extension capture

- Recording must be disabled by default.
- Recording must be enabled only for the active tab.
- Recording state must be visible in the popup.
- Only POST fetch requests must be captured.
- Query strings must not be captured.
- Authorization headers must not be captured.
- Non-JSON bodies must not be captured as JSON.
- Captures must be forwarded only to approved dashboard hosts.
- The extension must remove recording state when the tab closes.

### FR-11: Capture redaction

- JSON bodies larger than 32 KB must be omitted.
- Object properties matching sensitive names must be redacted.
- Bearer tokens and common credential patterns must be redacted.
- Email addresses must be redacted.
- URL query strings must be omitted.
- Redacted events must still include capture status or failure metadata.
- Oversized or malformed dashboard events must be rejected.

### FR-12: Captured trace visualization

- A captured request must appear in an `extension` branch.
- A captured node must show method, URL, content type, latency, timestamp, and response status.
- Captured request and response bodies must appear as JSON payload structures.
- Captured network failures must appear as failed nodes.
- Duplicate event IDs must not create duplicate nodes.
- Mock replay must not resend the captured URL.

### FR-13: Error handling

- Live-provider failures must produce a user-visible message.
- Replay JSON errors must produce an inspector alert.
- Step failures must create a failed node.
- Empty prompts must produce a visible error.
- Unsupported or invalid provider responses must fail visibly.
- Extension injection failures must appear in the popup.

## 8. Non-functional requirements

### NFR-1: Performance

- The simulated step delay should remain 350-800 ms per step.
- Node selection should update the inspector without a full page reload.
- JSON payload editors should support objects up to the application's current body limits.
- Captured event forwarding should not block the original fetch response.

### NFR-2: Reliability

- Trace node IDs must be unique.
- Fork operations must not mutate source nodes.
- Replay must stop on step errors.
- Store operations must reject missing nodes.
- Duplicate extension events must be ignored.

### NFR-3: Security

- Live API keys must not be persisted.
- Authorization headers must not be captured.
- Sensitive JSON keys must be redacted before forwarding.
- The extension must only forward events to configured dashboard hosts.
- Captured requests must not be replayed over the network.
- The dashboard must validate extension event shape and size.

### NFR-4: Privacy

- Recording must be explicit.
- Trace data must be browser-local.
- No application database is required.
- Captured payloads must not be stored by the extension.
- Clearing or closing a session must remove trace state according to browser session rules.

### NFR-5: Usability

- Users must understand which agent mode is active.
- Success, failure, mock, and chaos states must be visually distinct.
- The timeline must expose branch and node counts.
- The inspector must clearly identify input and output editors.
- The interface must provide an actionable clear-session control.
- The application must provide visible extension connection status.

### NFR-6: Compatibility

- The dashboard must build as a Vite static application.
- The dashboard must run in modern Chromium browsers.
- The extension must use Chrome Manifest V3.
- The extension must support standard fetch-based POST capture.
- The provider integration must support browser-compatible fetch requests.

### NFR-7: Maintainability

- Agent step logic must remain separate from UI components.
- Trace state must remain separate from provider execution.
- Node data must follow one shared `TraceNode` contract.
- Capture event validation must be enforced at dashboard boundaries.
- Host configuration must be visible in the extension manifest and forwarding code.

### NFR-8: Accessibility

- Interactive controls must expose accessible names.
- Status information must not depend only on color.
- JSON editors must have labels.
- Alerts must use an appropriate live region or alert role.
- Buttons and controls must remain keyboard-operable.

## 9. Acceptance criteria

### AC-1: First run

Given the dashboard is loaded,
when the user selects Run Demo Agent,
then five nodes appear in a main branch,
and the final node is a booking draft,
and no real booking request is sent.

### AC-2: Policy failure

Given a simulated run encounters a calendar mismatch or over-budget selected flight,
when budget validation executes,
then the validation node is marked failed,
and the booking draft is marked blocked.

### AC-3: Payload fork

Given a non-final node is selected,
when valid input or output JSON is edited and replay starts,
then a new branch is created,
the source node remains unchanged,
and downstream steps execute under the new branch.

### AC-4: Invalid JSON

Given an input or output editor contains invalid JSON,
when replay starts,
then replay is blocked,
and an inspector error identifies the invalid field.

### AC-5: Chaos replay

Given chaos is armed on a selected node,
when replay reaches that node,
then a failed step or error node is recorded,
and the timeline identifies the node as chaos-affected.

### AC-6: Live mode

Given a valid provider and API key are configured,
when live mode runs,
then provider calls receive the selected step context,
JSON responses are validated,
and valid results appear as trace nodes.

### AC-7: Extension capture

Given recording is enabled for the active tab,
when a POST fetch response is received,
then a redacted extension node appears in the dashboard,
and the original fetch response is not modified.

### AC-8: Extension privacy

Given a captured request contains sensitive values,
when the event is forwarded,
then sensitive keys and credential patterns are redacted,
query strings are absent,
and authorization headers are absent.

### AC-9: Captured replay

Given a captured external POST node is selected,
when mock-fork replay is started,
then no browser request is sent to the captured URL,
and a mocked local replay node is created.

### AC-10: Session clear

Given a session contains trace nodes and a live provider key,
when the user clears the session,
then nodes are removed,
provider mode returns to simulated,
and the live key is cleared.

## 10. User experience requirements

### 10.1 Visual hierarchy

The dashboard should present:

- Header controls at the top.
- Scenario prompt below the header.
- Trace timeline on the left or primary workspace side.
- Step inspector on the right or secondary workspace side.
- Ephemeral-session and product status in the footer.

### 10.2 State visibility

The UI must clearly show:

- Running state.
- Replay state.
- Simulated versus live mode.
- Extension connected versus offline.
- Selected node.
- Successful, failed, and mocked nodes.
- Armed chaos state.

### 10.3 Feedback

The interface must provide:

- Visible run errors.
- Visible replay validation errors.
- Visible live-provider configuration errors.
- Visible recording status.
- A final-state indicator for blocked booking drafts.

## 11. Metrics

### 11.1 Product metrics

- Number of demo runs per session.
- Number of replay branches created.
- Number of chaos scenarios attempted.
- Number of live-provider runs.
- Number of captured extension events.
- Percentage of runs that end with policy failure.
- Percentage of replay attempts blocked by invalid JSON.

### 11.2 Quality metrics

- Duplicate extension events.
- Invalid provider JSON responses.
- Provider HTTP failure rate.
- Captured event rejection rate.
- Replay failures caused by invalid payloads.
- Store errors from missing or duplicate nodes.

No metrics should include live API keys or unredacted captured payloads.

## 12. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Provider key misuse | Credential exposure | Keep key in memory and mask input |
| Browser-local persistence loss | Trace unavailable after session ends | State only intended for temporary debugging |
| Incomplete redaction | Sensitive data exposure | Limit capture, apply multiple redaction rules, document limitations |
| Captured POST replay by accident | Duplicate external actions | Explicitly mock-replay external nodes and never use original URL |
| Live provider hallucinations | Incorrect execution result | JSON contracts, policy validation, no real booking action |
| Extension host mismatch | Capture cannot reach dashboard | Centralize and document allowed host patterns |
| Browser CORS restrictions | Live provider calls fail | Surface provider and HTTP errors; consider backend proxy in future |
| Session storage growth | Browser quota or performance impact | Apply payload and event limits |

## 13. Release scope

### 13.1 MVP

- Simulated five-step agent run.
- Timeline and inspector.
- Payload editing and replay.
- Fork branch creation.
- Chaos injection.
- Live OpenAI and Gemini support.
- Chrome extension traffic capture.
- Session-local persistence.
- Privacy redaction.

### 13.2 Future enhancements

- Server-side trace storage.
- Authentication and team workspaces.
- Trace import and export.
- OpenTelemetry or vendor telemetry integration.
- Automated replay suites.
- Additional agent domains beyond travel.
- Provider proxy to protect credentials.
- Backend policy engine.
- Advanced redaction and secret scanning.
- Trace search and comparison.
- Dashboard history across sessions.

## 14. Open decisions

The following decisions are intentionally not part of the MVP:

- Whether live API keys should eventually use a backend vault or proxy.
- Whether traces should become persistent multi-session records.
- Whether to support additional provider APIs.
- Whether to support trace export formats such as JSON or HAR.
- Whether to add a server-side policy engine.
- Whether to support real travel inventory behind a sandboxed provider.

## 15. Launch readiness checklist

- Dashboard builds successfully.
- Simulated run creates five valid nodes.
- Live provider configuration is optional.
- API keys remain out of persistent storage.
- Fork and replay preserve original nodes.
- Chaos failure states are visible.
- Extension installs in Chrome Developer mode.
- Per-tab capture starts disabled.
- Captured data is redacted before forwarding.
- Captured replay remains mock-only.
- Session clearing resets trace and provider state.
- HLD and LLD remain synchronized with implementation.
