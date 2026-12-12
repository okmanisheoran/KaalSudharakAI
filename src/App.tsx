import { useState } from 'react'
import { Header } from './components/Header'
import { InspectorPanel } from './components/InspectorPanel'
import { TimelinePanel } from './components/TimelinePanel'
import {
  clearLiveProviderKey,
  replayBranchFrom,
  runAgent,
  type AgentMode,
} from './engine/agentSimulator'
import { useExtensionBridge } from './hooks/useExtensionBridge'
import { useTraceStore } from './store/useTraceStore'
import './App.css'

const demoPrompt =
  'Find a flight from San Francisco to New York on 2027-01-15 with a budget of $1,200.'

function App() {
  const nodes = useTraceStore((state) => state.nodes)
  const selectedNodeId = useTraceStore((state) => state.selectedNodeId)
  const selectedNode = nodes.find((node) => node.id === selectedNodeId) ?? null
  const selectNode = useTraceStore((state) => state.selectNode)
  const forkFromNode = useTraceStore((state) => state.forkFromNode)
  const injectChaos = useTraceStore((state) => state.injectChaos)
  const resetSession = useTraceStore((state) => state.resetSession)
  const [prompt, setPrompt] = useState(demoPrompt)
  const [isRunning, setIsRunning] = useState(false)
  const [isReplaying, setIsReplaying] = useState(false)
  const [mode, setMode] = useState<AgentMode>('simulated')
  const extensionConnected = useExtensionBridge()
  const [notice, setNotice] = useState('')

  const runDemo = async () => {
    if (isRunning) {
      return
    }

    setNotice('')
    setIsRunning(true)
    try {
      await runAgent(prompt)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'The agent run failed.')
    } finally {
      setIsRunning(false)
    }
  }

  const clearSession = () => {
    resetSession()
    clearLiveProviderKey()
    setMode('simulated')
    setNotice('')
  }

  const forkAndReplay = async (
    nodeId: string,
    modifiedInput: Record<string, unknown>,
    mockOutputOverride?: Record<string, unknown>,
  ) => {
    setNotice('')
    setIsReplaying(true)
    try {
      const fork = forkFromNode(nodeId, modifiedInput, mockOutputOverride)
      await replayBranchFrom(fork.id)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Branch replay failed.')
    } finally {
      setIsReplaying(false)
    }
  }

  return (
    <div className="app-shell">
      <Header
        extensionConnected={extensionConnected}
        isRunning={isRunning}
        mode={mode}
        onClearSession={clearSession}
        onModeChange={setMode}
        onRunDemo={runDemo}
      />

      <main className="workspace">
        <section className="scenario-bar" aria-label="Agent scenario">
          <div className="scenario-label">
            <span className="scenario-prompt-icon" aria-hidden="true">
              {'>'}_
            </span>
            <div>
              <span className="eyebrow">AGENT PROMPT</span>
              <span className="scenario-hint">Editable demo request</span>
            </div>
          </div>
          <input
            aria-label="Demo travel request"
            className="scenario-input"
            onChange={(event) => setPrompt(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !isRunning) {
                void runDemo()
              }
            }}
            value={prompt}
          />
          <div className={`mode-chip ${mode === 'live' ? 'mode-live' : ''}`}>
            <span className="mode-dot" />
            {mode === 'live' ? 'LIVE MODEL' : 'SIMULATED'}
          </div>
        </section>

        {notice && (
          <div className="notice-banner" role="alert">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice('')} aria-label="Dismiss message">
              ×
            </button>
          </div>
        )}

        <div className="workspace-grid">
          <TimelinePanel
            nodes={nodes}
            selectedNodeId={selectedNodeId}
            onSelectNode={selectNode}
          />
          <InspectorPanel
            isReplaying={isReplaying}
            node={selectedNode}
            onForkAndReplay={forkAndReplay}
            onInjectChaos={injectChaos}
          />
        </div>

        <footer className="workspace-footer">
          <span>
            <span className="footer-pulse" />
            Trace data lives in this tab only
          </span>
          <span>KAALSUDHARAK <b>·</b> AGENT OBSERVABILITY LAB</span>
        </footer>
      </main>
    </div>
  )
}

export default App
