;(() => {
  const bridgeSource = 'kaalsudharak-extension-bridge'

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type !== 'KAAL_DASHBOARD_TRACE' || !isTraceEvent(message.event)) {
      return
    }

    window.postMessage(
      {
        source: bridgeSource,
        type: 'KAALSUDHARAK_TRACE_EVENT',
        event: message.event,
        sourceTabId: Number.isInteger(message.sourceTabId)
          ? message.sourceTabId
          : null,
      },
      location.origin,
    )
  })

  window.addEventListener('message', (message) => {
    if (
      message.source !== window ||
      message.origin !== location.origin ||
      message.data?.source !== 'kaalsudharak-dashboard' ||
      message.data?.type !== 'EXTENSION_PING'
    ) {
      return
    }

    window.postMessage(
      { source: bridgeSource, type: 'EXTENSION_STATUS', connected: true },
      location.origin,
    )
  })

  window.postMessage(
    { source: bridgeSource, type: 'EXTENSION_STATUS', connected: true },
    location.origin,
  )

  function isTraceEvent(event) {
    return (
      event &&
      typeof event === 'object' &&
      event.method === 'POST' &&
      typeof event.url === 'string' &&
      typeof event.latencyMs === 'number' &&
      Number.isFinite(event.latencyMs) &&
      event.latencyMs >= 0 &&
      (event.responseStatus === null ||
        (Number.isInteger(event.responseStatus) &&
          event.responseStatus >= 100 &&
          event.responseStatus <= 599))
    )
  }
})()
