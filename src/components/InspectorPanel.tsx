import { useState } from 'react'
import {
  AlertTriangle,
  Braces,
  ChevronDown,
  Clock3,
  GitBranch,
  RotateCcw,
  ShieldAlert,
  WandSparkles,
  Zap,
} from 'lucide-react'
import type { ChaosType, JsonObject, TraceNode } from '../store/useTraceStore'

interface InspectorPanelProps {
  isReplaying: boolean
  node: TraceNode | null
  onForkAndReplay: (
    nodeId: string,
    modifiedInput: JsonObject,
    mockOutputOverride?: JsonObject,
  ) => Promise<void>
  onInjectChaos: (nodeId: string, chaosType: ChaosType) => void
}

interface NodeDraft {
  nodeId: string
  inputText: string
  outputText: string
  editorError: string
  chaosMessage: string
}

const chaosOptions: { value: ChaosType; label: string; shortLabel: string }[] = [
  { value: 'timeout', label: 'Simulate 504 Timeout', shortLabel: '504 TIMEOUT' },
  { value: 'malformed_json', label: 'Corrupt JSON', shortLabel: 'CORRUPT JSON' },
  { value: 'rate_limit', label: '429 Rate Limit', shortLabel: '429 RATE LIMIT' },
]

function parseJsonObject(value: string, label: string): JsonObject {
  let parsed: unknown
  try {
    parsed = JSON.parse(value)
  } catch {
    throw new Error(`${label} must contain valid JSON.`)
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error(`${label} must be a JSON object.`)
  }
  return parsed as JsonObject
}

function pretty(value: JsonObject): string {
  return JSON.stringify(value, null, 2)
}

export function InspectorPanel({
  isReplaying,
  node,
  onForkAndReplay,
  onInjectChaos,
}: InspectorPanelProps) {
  const [chaosType, setChaosType] = useState<ChaosType>('timeout')
  const [draft, setDraft] = useState<NodeDraft | null>(null)
  const currentDraft =
    node && draft?.nodeId === node.id
      ? draft
      : node
        ? {
            nodeId: node.id,
            inputText: pretty(node.inputPayload),
            outputText: pretty(node.outputPayload),
            editorError: '',
            chaosMessage: '',
          }
        : null
  const inputText = currentDraft?.inputText ?? ''
  const outputText = currentDraft?.outputText ?? ''
  const editorError = currentDraft?.editorError ?? ''
  const chaosMessage = currentDraft?.chaosMessage ?? ''

  const updateDraft = (updates: Partial<NodeDraft>) => {
    if (!node) {
      return
    }

    const baseDraft =
      draft?.nodeId === node.id
        ? draft
        : {
            nodeId: node.id,
            inputText: pretty(node.inputPayload),
            outputText: pretty(node.outputPayload),
            editorError: '',
            chaosMessage: '',
          }
    setDraft({ ...baseDraft, ...updates })
  }

  const isFinalStep = node?.title === 'Finalize Booking'
  const isExternalRequest =
    node?.type === 'tool_call' &&
    node.inputPayload.method === 'POST' &&
    typeof node.inputPayload.url === 'string' &&
    typeof node.inputPayload.capturedAt === 'string'
  const injectedChaos = chaosOptions.find((option) => option.value === node?.chaosInjected)

  const injectSelectedChaos = () => {
    if (!node) {
      return
    }
    onInjectChaos(node.id, chaosType)
    const option = chaosOptions.find((item) => item.value === chaosType)
    updateDraft({
      chaosMessage: `${option?.shortLabel ?? 'CHAOS'} armed on this step`,
    })
  }

  const rewindAndFork = async () => {
    if (!node || isFinalStep) {
      return
    }

    try {
      const modifiedInput = parseJsonObject(inputText, 'Input')
      const modifiedOutput = parseJsonObject(outputText, 'Output')
      const outputChanged = pretty(modifiedOutput) !== pretty(node.outputPayload)
      await onForkAndReplay(
        node.id,
        modifiedInput,
        outputChanged ? modifiedOutput : undefined,
      )
      updateDraft({ editorError: '' })
    } catch (error) {
      updateDraft({
        editorError:
          error instanceof Error ? error.message : 'Could not replay this branch.',
      })
    }
  }

  return (
    <section className="panel inspector-panel" aria-labelledby="inspector-heading">
      <div className="panel-heading inspector-heading">
        <div className="panel-title-group">
          <div className="panel-icon panel-icon-cyan">
            <Braces size={16} />
          </div>
          <div>
            <div className="panel-kicker">TIME-TRAVEL INSPECTOR <span>02</span></div>
            <h2 id="inspector-heading">Step Inspector</h2>
          </div>
        </div>
        {node && (
          <span className="inspector-index">
            STEP {String(node.stepIndex + 1).padStart(2, '0')}
          </span>
        )}
      </div>

      {!node ? (
        <div className="inspector-empty">
          <div className="inspector-empty-icon"><WandSparkles size={20} /></div>
          <strong>Nothing selected yet</strong>
          <p>Run the demo, then select any timeline node to inspect or replay its payload.</p>
          <div className="empty-shortcut">
            <span>INPUT</span><i />
            <span>AGENT STEP</span><i />
            <span>OUTPUT</span>
          </div>
        </div>
      ) : (
        <>
          <div className="inspected-step">
            <div className={`inspected-step-icon status-${node.status}`}>
              {node.status === 'failed' ? <AlertTriangle size={17} /> : <Braces size={17} />}
            </div>
            <div className="inspected-step-copy">
              <span className="inspected-branch">
                <GitBranch size={12} />
                {node.branchName === 'main'
                  ? 'MAIN TIMELINE'
                  : node.branchName.startsWith('branch-')
                    ? `FORK ${node.branchName.slice(7)}`
                    : node.branchName.toUpperCase()}
              </span>
              <strong>{node.title}</strong>
            </div>
            <span className={`step-status status-label-${node.status}`}>
              <i />
              {node.status}
            </span>
          </div>

          <div className="inspector-meta-row">
            <span><Clock3 size={12} /> {node.latencyMs} ms latency</span>
            <span><Zap size={12} /> {node.tokens} tokens</span>
            <span className="type-tag">{node.type.replace('_', ' ')}</span>
          </div>

          <div className="json-editors">
            <label className="json-editor">
              <span className="json-editor-heading">
                <span><span className="editor-dot input-dot" /> INPUT PAYLOAD</span>
                <span className="editable-tag">EDITABLE</span>
              </span>
              <textarea
                aria-label="Editable input payload JSON"
                autoCapitalize="off"
                autoComplete="off"
                autoCorrect="off"
                onChange={(event) => updateDraft({ inputText: event.target.value })}
                spellCheck={false}
                value={inputText}
              />
            </label>
            <label className="json-editor">
              <span className="json-editor-heading">
                <span><span className="editor-dot output-dot" /> OUTPUT PAYLOAD</span>
                <span className="editable-tag">EDITABLE</span>
              </span>
              <textarea
                aria-label="Editable output payload JSON"
                autoCapitalize="off"
                autoComplete="off"
                autoCorrect="off"
                onChange={(event) => updateDraft({ outputText: event.target.value })}
                spellCheck={false}
                value={outputText}
              />
            </label>
          </div>

          <div className="chaos-section">
            <div className="chaos-heading">
              <div>
                <span className="chaos-icon"><ShieldAlert size={14} /></span>
                <strong>Chaos Injector</strong>
              </div>
              <span className="chaos-caption">CONTROLLED FAILURE</span>
            </div>
            <div className="chaos-controls">
              <label className="chaos-select-wrap">
                <select
                  aria-label="Chaos injection type"
                  onChange={(event) => setChaosType(event.target.value as ChaosType)}
                  value={chaosType}
                >
                  {chaosOptions.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
                <ChevronDown size={14} />
              </label>
              <button
                className="button button-chaos"
                onClick={injectSelectedChaos}
                type="button"
              >
                <Zap size={13} />
                Inject
              </button>
            </div>
            {(chaosMessage || injectedChaos) && (
              <p className="chaos-feedback">
                <span />
                {chaosMessage || `${injectedChaos?.shortLabel} is armed on this step`}
              </p>
            )}
          </div>

          {editorError && <p className="editor-error" role="alert">{editorError}</p>}

          <button
            className="button button-fork"
            disabled={isReplaying || isFinalStep}
            onClick={() => void rewindAndFork()}
            type="button"
          >
            <RotateCcw size={16} />
            {isReplaying
              ? 'Replaying downstream steps…'
              : isExternalRequest
                ? 'Mock-Fork & Replay Locally'
                : 'Rewind & Fork Timeline'}
            {!isReplaying && <GitBranch size={15} className="fork-button-icon" />}
          </button>
          <p className="fork-helper">
            <span><i /> No database writes</span>
            <span>
              {isFinalStep
                ? 'This is the final step'
                : isExternalRequest
                  ? 'Captured POST is never resent'
                  : 'Original trace stays untouched'}
            </span>
          </p>
        </>
      )}
    </section>
  )
}
