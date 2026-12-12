;(() => {
  const recorderFlag = '__KAALSUDHARAK_CONTENT_RECORDER__'
  if (globalThis[recorderFlag]) {
    return
  }
  globalThis[recorderFlag] = true

  const pageSource = 'kaalsudharak-main-world'
  const extensionSource = 'kaalsudharak-content-script'
  let recordingEnabled = false

  window.addEventListener('message', (message) => {
    if (
      message.source !== window ||
      message.data?.source !== pageSource ||
      message.data?.type !== 'TRACE_EVENT' ||
      !recordingEnabled ||
      !isTraceEvent(message.data.event)
    ) {
      return
    }

    chrome.runtime.sendMessage(
      { type: 'KAAL_CAPTURED_FETCH', event: message.data.event },
      () => void chrome.runtime.lastError,
    )
  })

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type !== 'KAAL_SET_RECORDING' || typeof message.enabled !== 'boolean') {
      return
    }

    recordingEnabled = message.enabled
    window.postMessage(
      {
        source: extensionSource,
        type: 'SET_RECORDING',
        enabled: recordingEnabled,
      },
      '*',
    )
    sendResponse({ ok: true })
  })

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
