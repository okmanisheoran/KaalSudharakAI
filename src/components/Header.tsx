import { useState } from 'react'
import {
  Activity,
  Check,
  ChevronDown,
  CircleHelp,
  KeyRound,
  Play,
  PlugZap,
  RotateCcw,
  Workflow,
} from 'lucide-react'
import {
  clearLiveProviderKey,
  configureLiveProvider,
  type AgentMode,
  type LiveProvider,
} from '../engine/agentSimulator'

interface HeaderProps {
  extensionConnected: boolean
  isRunning: boolean
  mode: AgentMode
  onClearSession: () => void
  onModeChange: (mode: AgentMode) => void
  onRunDemo: () => void
}

export function Header({
  extensionConnected,
  isRunning,
  mode,
  onClearSession,
  onModeChange,
  onRunDemo,
}: HeaderProps) {
  const [provider, setProvider] = useState<LiveProvider>('openai')
  const [apiKey, setApiKey] = useState('')
  const [model, setModel] = useState('')
  const [connectionError, setConnectionError] = useState('')

  const connectLiveProvider = () => {
    try {
      configureLiveProvider(provider, apiKey, model || undefined)
      onModeChange('live')
      setConnectionError('')
    } catch (error) {
      setConnectionError(
        error instanceof Error ? error.message : 'Could not configure live mode.',
      )
    }
  }

  const switchToSimulation = () => {
    clearLiveProviderKey()
    setApiKey('')
    setConnectionError('')
    onModeChange('simulated')
  }

  const handleClear = () => {
    setApiKey('')
    setModel('')
    setConnectionError('')
    onClearSession()
  }

  return (
    <header className="topbar">
      <a className="brand-lockup" href="/" aria-label="KaalSudharak home">
        <span className="brand-mark">
          <Workflow size={19} strokeWidth={2.2} />
        </span>
        <span className="brand-copy">
          <span className="brand-name">Kaal<span>Sudharak</span></span>
          <span className="brand-subtitle">AGENT TRACE WORKBENCH</span>
        </span>
      </a>

      <div className="header-status">
        <span className="session-pill">
          <span className="session-pulse" />
          <span>Ephemeral Session Active</span>
          <i />
          <span className="zero-db">Zero-DB</span>
        </span>
      </div>

      <div className="header-actions">
        <details className="live-settings">
          <summary>
            <KeyRound size={14} />
            {mode === 'live' ? 'Live model connected' : 'Connect live model'}
            <ChevronDown size={13} className="settings-chevron" />
          </summary>
          <div className="live-settings-popover">
            <div className="popover-heading">
              <div>
                <span className="eyebrow">OPTIONAL PROVIDER</span>
                <strong>Live model key</strong>
              </div>
              <span className="memory-note">MEMORY ONLY</span>
            </div>
            <label>
              Provider
              <select
                onChange={(event) => setProvider(event.target.value as LiveProvider)}
                value={provider}
              >
                <option value="openai">OpenAI</option>
                <option value="gemini">Google Gemini</option>
              </select>
            </label>
            <label>
              API key
              <input
                autoComplete="off"
                onChange={(event) => setApiKey(event.target.value)}
                placeholder="Paste a provider key"
                type="password"
                value={apiKey}
              />
            </label>
            <label>
              Model <span className="optional-label">optional</span>
              <input
                autoComplete="off"
                onChange={(event) => setModel(event.target.value)}
                placeholder={provider === 'openai' ? 'gpt-4.1-mini' : 'gemini-2.5-flash'}
                value={model}
              />
            </label>
            {connectionError && <p className="form-error">{connectionError}</p>}
            <div className="popover-actions">
              <button className="button button-muted" onClick={switchToSimulation} type="button">
                Use simulated
              </button>
              <button className="button button-connect" onClick={connectLiveProvider} type="button">
                <Check size={14} />
                Connect
              </button>
            </div>
            <p className="provider-disclaimer">
              The key is held in memory and sent directly to your provider. No booking is made.
            </p>
          </div>
        </details>

        <span
          aria-label={
            extensionConnected
              ? 'Live Extension Stream Connected'
              : 'Extension Offline'
          }
          className={`extension-badge ${extensionConnected ? '' : 'extension-disconnected'}`}
        >
          <PlugZap size={14} />
          <span className="extension-dot" />
          {extensionConnected ? (
            <span className="extension-label">
              <span className="extension-label-full">Live Extension Stream Connected</span>
              <span className="extension-label-short">Live Stream</span>
            </span>
          ) : (
            'Extension Offline'
          )}
          <CircleHelp size={13} className="help-icon" />
        </span>

        <button
          className="button button-clear"
          onClick={handleClear}
          type="button"
          title="Clear this tab's trace and live key"
        >
          <RotateCcw size={14} />
          Clear Session
        </button>
        <button
          className="button button-run"
          disabled={isRunning}
          onClick={onRunDemo}
          type="button"
        >
          <span className="run-icon">
            <Play size={13} fill="currentColor" />
          </span>
          {isRunning ? 'Running Agent…' : 'Run Demo Agent'}
          {!isRunning && <Activity size={14} className="run-spark" />}
        </button>
      </div>
    </header>
  )
}
