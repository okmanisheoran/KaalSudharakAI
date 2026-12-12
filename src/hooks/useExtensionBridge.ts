import { useEffect, useState } from 'react'
import { useTraceStore, type TraceNode } from '../store/useTraceStore'

interface ExtensionTraceEvent {
  id: string
  method: 'POST'
  url: string
  requestBody: unknown
  responseBody: unknown
  responseStatus: number | null
  responseOk: boolean
  latencyMs: number
  contentType: string
  networkError: boolean
  timestamp: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isExtensionTraceEvent(value: unknown): value is ExtensionTraceEvent {
  if (!isRecord(value)) {
    return false
  }

  try {
    if (JSON.stringify(value).length > 72 * 1024) {
      return false
    }
  } catch {
    return false
  }

  return (
    typeof value.id === 'string' &&
    value.id.length <= 100 &&
    value.method === 'POST' &&
    typeof value.url === 'string' &&
    value.url.length <= 2048 &&
    typeof value.responseOk === 'boolean' &&
    typeof value.latencyMs === 'number' &&
    Number.isFinite(value.latencyMs) &&
    value.latencyMs >= 0 &&
    typeof value.contentType === 'string' &&
    value.contentType.length <= 200 &&
    typeof value.networkError === 'boolean' &&
    typeof value.timestamp === 'string' &&
    value.timestamp.length <= 80 &&
    (value.responseStatus === null ||
      (typeof value.responseStatus === 'number' &&
        Number.isInteger(value.responseStatus) &&
        value.responseStatus >= 100 &&
        value.responseStatus <= 599))
  )
}

function payloadObject(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : { value }
}

function traceTitle(url: string): string {
  try {
    return `POST ${new URL(url).pathname}`
  } catch {
    return `POST ${url.slice(0, 100)}`
  }
}

function createExternalTraceNode(
  event: ExtensionTraceEvent,
  sourceTabId: unknown,
  previousNode: TraceNode | undefined,
): TraceNode {
  return {
    id: event.id,
    parentId: previousNode?.id ?? null,
    branchName: 'extension',
    stepIndex: (previousNode?.stepIndex ?? -1) + 1,
    type: 'tool_call',
    title: traceTitle(event.url),
    inputPayload: {
      method: event.method,
      url: event.url,
      contentType: event.contentType,
      request: payloadObject(event.requestBody),
      capturedAt: event.timestamp,
      sourceTabId: Number.isInteger(sourceTabId) ? sourceTabId : null,
    },
    outputPayload: {
      status: event.responseStatus,
      ok: event.responseOk,
      response: payloadObject(event.responseBody),
      networkError: event.networkError,
    },
    latencyMs: Math.round(event.latencyMs),
    tokens: 0,
    status:
      event.networkError ||
      event.responseStatus === null ||
      event.responseStatus >= 400
        ? 'failed'
        : 'success',
  }
}

export function useExtensionBridge(): boolean {
  const [connected, setConnected] = useState(false)

  useEffect(() => {
    const handleMessage = (message: MessageEvent<unknown>) => {
      if (
        message.source !== window ||
        message.origin !== window.location.origin ||
        !isRecord(message.data)
      ) {
        return
      }

      const data = message.data
      if (
        data.type === 'EXTENSION_STATUS' &&
        data.source === 'kaalsudharak-extension-bridge' &&
        data.connected === true
      ) {
        setConnected(true)
        return
      }

      if (data.type !== 'KAALSUDHARAK_TRACE_EVENT') {
        return
      }
      if (
        typeof data.source === 'string' &&
        data.source !== 'kaalsudharak-extension-bridge' &&
        data.source !== 'kaalsudharak-content-script'
      ) {
        return
      }

      const eventPayload = isRecord(data.event)
        ? data.event
        : isRecord(data.payload)
          ? data.payload
          : isRecord(data.detail)
            ? data.detail
            : data
      if (!isExtensionTraceEvent(eventPayload)) {
        return
      }

      const event = eventPayload
      const sourceTabId = data.sourceTabId ?? eventPayload.sourceTabId
      const state = useTraceStore.getState()
      if (state.nodes.some((node) => node.id === event.id)) {
        return
      }

      const previousNode = [...state.nodes]
        .reverse()
        .find((node) => node.branchName === 'extension')
      state.addNode(
        createExternalTraceNode(event, sourceTabId, previousNode),
      )
      setConnected(true)
    }

    window.addEventListener('message', handleMessage)
    window.postMessage(
      { source: 'kaalsudharak-dashboard', type: 'EXTENSION_PING' },
      window.location.origin,
    )
    return () => window.removeEventListener('message', handleMessage)
  }, [])

  return connected
}
