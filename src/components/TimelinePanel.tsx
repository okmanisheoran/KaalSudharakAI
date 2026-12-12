import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Clock3,
  GitBranch,
  Layers3,
  Sparkles,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import type { TraceNode } from '../store/useTraceStore'

interface TimelinePanelProps {
  nodes: TraceNode[]
  selectedNodeId: string | null
  onSelectNode: (id: string) => void
}

const demoSteps = [
  'Parse User Intent',
  'Search Flights API',
  'Check Calendar Conflicts',
  'Validate Budget Policy',
  'Finalize Booking',
]

function branchLabel(branchName: string): string {
  if (branchName === 'main') {
    return 'Main'
  }
  if (branchName === 'extension') {
    return 'Extension'
  }
  if (branchName.startsWith('branch-')) {
    return `Fork-${branchName.slice('branch-'.length)}`
  }
  if (branchName.startsWith('run-')) {
    return `Run ${branchName.slice('run-'.length)}`
  }
  return branchName
}

function nodeIcon(node: TraceNode): LucideIcon {
  if (node.status === 'failed' || node.type === 'error') {
    return AlertTriangle
  }
  if (node.status === 'mocked') {
    return Sparkles
  }
  if (node.type === 'tool_call') {
    return Wrench
  }
  return CheckCircle2
}

function formatLatency(latencyMs: number): string {
  if (latencyMs >= 1000) {
    return `${(latencyMs / 1000).toFixed(1)}s`
  }
  return `${latencyMs}ms`
}

export function TimelinePanel({
  nodes,
  selectedNodeId,
  onSelectNode,
}: TimelinePanelProps) {
  const groupedNodes = new Map<string, TraceNode[]>()
  for (const node of nodes) {
    const branchNodes = groupedNodes.get(node.branchName) ?? []
    branchNodes.push(node)
    groupedNodes.set(node.branchName, branchNodes)
  }

  const branches = [...groupedNodes.entries()].sort(([left], [right]) => {
    if (left === 'main') return -1
    if (right === 'main') return 1
    return left.localeCompare(right, undefined, { numeric: true })
  })
  const errorCount = nodes.filter(
    (node) => node.status === 'failed' || node.type === 'error',
  ).length

  return (
    <section className="panel timeline-panel" aria-labelledby="timeline-heading">
      <div className="panel-heading timeline-heading">
        <div className="panel-title-group">
          <div className="panel-icon panel-icon-gold">
            <GitBranch size={16} />
          </div>
          <div>
            <div className="panel-kicker">TRACE EXPLORER <span>01</span></div>
            <h1 id="timeline-heading">Branching Timeline</h1>
          </div>
        </div>
        <div className="timeline-metrics">
          <span className="metric-pill"><Layers3 size={13} /> {branches.length || 0} branches</span>
          {errorCount > 0 && (
            <span className="metric-pill metric-error">
              <AlertTriangle size={13} /> {errorCount} error{errorCount === 1 ? '' : 's'}
            </span>
          )}
          <span className="node-count">{nodes.length.toString().padStart(2, '0')} NODES</span>
        </div>
      </div>

      <div className="timeline-legend">
        <span><i className="legend-dot legend-success" /> Successful step</span>
        <span><i className="legend-dot legend-failed" /> Policy issue</span>
        <span><i className="legend-dot legend-mocked" /> Fork / mock</span>
        <span className="legend-hint">Select a node to inspect its payload</span>
      </div>

      <div className="branch-tracks">
        {branches.map(([branchName, branchNodes]) => (
          <div className="branch-track" key={branchName}>
            <div className={`branch-rail-label ${branchName === 'main' ? 'rail-main' : 'rail-fork'}`}>
              <span className="rail-icon">
                {branchName === 'main' ? <Layers3 size={13} /> : <GitBranch size={13} />}
              </span>
              <span>{branchLabel(branchName)}</span>
              <small>{branchNodes.length} step{branchNodes.length === 1 ? '' : 's'}</small>
            </div>
            <div className="timeline-scroll">
              <div className="timeline-track">
                {branchNodes.map((node, index) => {
                  const Icon = nodeIcon(node)
                  const isSelected = selectedNodeId === node.id
                  const isFailed = node.status === 'failed' || node.type === 'error'
                  return (
                    <div className="timeline-step-wrap" key={node.id}>
                      {index > 0 && <span className="timeline-connector" />}
                      <button
                        aria-pressed={isSelected}
                        className={[
                          'timeline-node',
                          isSelected ? 'node-selected' : '',
                          isFailed ? 'node-failed' : '',
                          node.status === 'mocked' ? 'node-mocked' : '',
                        ].filter(Boolean).join(' ')}
                        onClick={() => onSelectNode(node.id)}
                        type="button"
                      >
                        <span className="node-orb">
                          <Icon size={15} strokeWidth={2.2} />
                        </span>
                        <span className="node-order">STEP {String(node.stepIndex + 1).padStart(2, '0')}</span>
                        <span className="node-title">{node.title}</span>
                        <span className="node-meta">
                          <span className={`latency-badge ${isFailed ? 'latency-error' : ''}`}>
                            <Clock3 size={10} />
                            {formatLatency(node.latencyMs)}
                          </span>
                          {isFailed && <span className="node-error-label">ISSUE</span>}
                          {node.status === 'mocked' && <span className="node-mock-label">MOCKED</span>}
                        </span>
                        {node.chaosInjected && (
                          <span className="chaos-marker" title={`Chaos: ${node.chaosInjected}`}>
                            <AlertTriangle size={11} /> CHAOS
                          </span>
                        )}
                      </button>
                    </div>
                  )
                })}
                {branchName === 'main' && branchNodes.length > 0 && (
                  <span className="timeline-end" aria-hidden="true"><Circle size={10} /></span>
                )}
              </div>
            </div>
          </div>
        ))}

        {branches.length === 0 && (
          <div className="empty-timeline">
            <div className="empty-orbit">
              <GitBranch size={23} />
              <span />
            </div>
            <div>
              <strong>Your agent trace will appear here</strong>
              <p>Run the demo to create a five-step journey. Fork any step to compare a new path.</p>
            </div>
            <div className="empty-step-preview" aria-label="Five agent steps">
              {demoSteps.map((step, index) => (
                <span key={step}>
                  <i>{String(index + 1).padStart(2, '0')}</i>
                  {step}
                </span>
              ))}
            </div>
          </div>
        )}

        {branches.length > 0 && !groupedNodes.has('branch-1') && (
          <div className="fork-hint">
            <span className="fork-hint-mark"><GitBranch size={14} /></span>
            <span>Choose any step and rewind to create a <b>Fork-1</b> timeline.</span>
          </div>
        )}
      </div>

      <div className="timeline-footnote">
        <span><Circle size={9} /> Root trace</span>
        <span><GitBranch size={12} /> Forks share history until their divergence point</span>
        <span className="timeline-legend-right"><span className="legend-line" /> EXECUTION ORDER</span>
      </div>
    </section>
  )
}
