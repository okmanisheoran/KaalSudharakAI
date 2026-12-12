;(() => {
  const recorderKey = '__KAALSUDHARAK_FETCH_RECORDER__'
  const recorder = window[recorderKey]
  if (recorder?.installed) {
    return
  }

  const state = { installed: true, recording: false }
  Object.defineProperty(window, recorderKey, {
    configurable: false,
    enumerable: false,
    value: state,
  })

  const source = 'kaalsudharak-main-world'
  const maxBodyBytes = 32 * 1024
  const sensitiveKey =
    /(authorization|cookie|secret|password|token|api[_-]?key|credential|session|email|phone|ssn|private[_-]?key)/i
  const secretText =
    /\b(?:bearer\s+[a-z0-9._~+/-]+=*|sk-[a-z0-9_-]{16,}|AIza[a-z0-9_-]{20,}|AKIA[A-Z0-9]{16}|gh[pousr]_[a-z0-9]{20,}|xox[baprs]-[a-z0-9-]{10,}|eyJ[a-z0-9_-]{10,}\.[a-z0-9_-]{10,}\.[a-z0-9_-]{10,})\b/gi
  const emailText = /\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/gi
  const originalFetch = window.fetch

  window.addEventListener('message', (message) => {
    if (
      message.source === window &&
      message.data?.source === 'kaalsudharak-content-script' &&
      message.data?.type === 'SET_RECORDING' &&
      typeof message.data.enabled === 'boolean'
    ) {
      state.recording = message.data.enabled
    }
  })

  window.fetch = function (...args) {
    if (!state.recording) {
      return originalFetch.apply(this, args)
    }
    let requestInfo
    try {
      requestInfo = getRequestInfo(args[0], args[1])
    } catch {
      return originalFetch.apply(this, args)
    }
    if (requestInfo.method !== 'POST') {
      return originalFetch.apply(this, args)
    }
    return recordPost(this, args, requestInfo)
  }

  async function recordPost(receiver, args, requestInfo) {
    const startedAt = performance.now()
    const requestBodyPromise = captureRequestBody(
      args[0],
      args[1],
      requestInfo.contentType,
    ).catch(() => ({ captured: false, reason: 'unavailable' }))

    let response
    try {
      response = await originalFetch.apply(receiver, args)
    } catch (error) {
      const latencyMs = Math.round(performance.now() - startedAt)
      void requestBodyPromise.then((requestBody) => {
        if (state.recording) {
          postTrace({
            method: 'POST',
            url: requestInfo.url,
            requestBody,
            responseBody: null,
            responseStatus: null,
            responseOk: false,
            latencyMs,
            contentType: requestInfo.contentType,
            networkError: true,
            timestamp: new Date().toISOString(),
          })
        }
      }).catch(() => {})
      throw error
    }

    const latencyMs = Math.round(performance.now() - startedAt)
    const responseStatus = response.status
    const responseOk = response.ok
    const responseContentType = response.headers.get('content-type') || ''
    let responseBodyPromise = Promise.resolve({
      captured: false,
      reason: 'unavailable',
    })
    try {
      responseBodyPromise = captureResponseBody(
        response.clone(),
        responseContentType,
      ).catch(() => ({ captured: false, reason: 'unavailable' }))
    } catch {
      responseBodyPromise = Promise.resolve({
        captured: false,
        reason: 'unavailable',
      })
    }

    void Promise.all([
      requestBodyPromise,
      responseBodyPromise,
    ])
      .then(([requestBody, responseBody]) => {
        if (!state.recording) {
          return
        }
        postTrace({
          method: 'POST',
          url: requestInfo.url,
          requestBody,
          responseBody,
          responseStatus,
          responseOk,
          latencyMs,
          contentType: responseContentType || requestInfo.contentType,
          networkError: false,
          timestamp: new Date().toISOString(),
        })
      })
      .catch(() => {})

    return response
  }

  function getRequestInfo(input, init) {
    const request = input instanceof Request ? input : null
    const method = String(init?.method || request?.method || 'GET').toUpperCase()
    const rawUrl = request?.url || String(input)
    const headers = new Headers(init?.headers || request?.headers || {})
    return {
      method,
      url: withoutQuery(rawUrl),
      contentType: headers.get('content-type') || '',
    }
  }

  function withoutQuery(rawUrl) {
    try {
      const url = new URL(rawUrl, location.href)
      const path = url.pathname.replace(
        /(\/(?:access[_-]?token|refresh[_-]?token|token|key|secret|password|session)\/)[^/]+/gi,
        '$1[REDACTED]',
      )
      return `${url.origin}${redactText(path)}`
    } catch {
      return redactText(String(rawUrl).split(/[?#]/, 1)[0].slice(0, 2048))
    }
  }

  async function captureRequestBody(input, init, contentType) {
    if (init?.body !== undefined && init.body !== null) {
      const body = init.body
      if (typeof body === 'string') {
        return parseJsonText(body, contentType)
      }
      if (body instanceof Blob && contentType.toLowerCase().includes('json')) {
        return parseJsonText(await body.slice(0, maxBodyBytes + 1).text(), contentType)
      }
      if (body instanceof ArrayBuffer && contentType.toLowerCase().includes('json')) {
        return parseJsonText(
          new TextDecoder().decode(body.slice(0, maxBodyBytes + 1)),
          contentType,
        )
      }
      return { captured: false, reason: 'non_json_body' }
    }
    if (input instanceof Request && contentType.toLowerCase().includes('json')) {
      return parseJsonText(await readLimitedText(input.clone().body), contentType)
    }
    return { captured: false, reason: 'non_json_body' }
  }

  async function captureResponseBody(response, contentType) {
    if (!contentType.toLowerCase().includes('json')) {
      return { captured: false, reason: 'non_json_response' }
    }
    return parseJsonText(await readLimitedText(response.body), contentType)
  }

  async function readLimitedText(stream) {
    if (!stream) {
      return ''
    }

    const reader = stream.getReader()
    const chunks = []
    let bytesRead = 0
    try {
      while (bytesRead <= maxBodyBytes) {
        const { done, value } = await reader.read()
        if (done) {
          break
        }
        chunks.push(value)
        bytesRead += value.byteLength
      }
      if (bytesRead > maxBodyBytes) {
        await reader.cancel()
        return null
      }
    } finally {
      reader.releaseLock()
    }

    const length = chunks.reduce((total, chunk) => total + chunk.byteLength, 0)
    const bytes = new Uint8Array(length)
    let offset = 0
    for (const chunk of chunks) {
      bytes.set(chunk, offset)
      offset += chunk.byteLength
    }
    return new TextDecoder().decode(bytes)
  }

  function parseJsonText(text, contentType) {
    if (typeof text !== 'string' || text.length > maxBodyBytes) {
      return { captured: false, reason: 'body_too_large' }
    }
    if (!contentType.toLowerCase().includes('json') && !/^\s*[{[]/.test(text)) {
      return { captured: false, reason: 'non_json_body' }
    }

    try {
      return { captured: true, value: redactValue(JSON.parse(text)) }
    } catch {
      return {
        captured: true,
        value: { malformedJson: redactText(text.slice(0, 2048)) },
      }
    }
  }

  function redactValue(value, depth = 0) {
    if (depth > 8) {
      return '[MAX_DEPTH]'
    }
    if (typeof value === 'string') {
      return redactText(value.slice(0, 4096))
    }
    if (Array.isArray(value)) {
      return value.slice(0, 100).map((item) => redactValue(item, depth + 1))
    }
    if (value && typeof value === 'object') {
      const entries = Object.entries(value).slice(0, 100)
      return Object.fromEntries(
        entries.map(([key, item]) => [
          key.slice(0, 128),
          sensitiveKey.test(key) ? '[REDACTED]' : redactValue(item, depth + 1),
        ]),
      )
    }
    return value
  }

  function redactText(value) {
    return value
      .replace(secretText, '[REDACTED]')
      .replace(emailText, '[REDACTED_EMAIL]')
  }

  function postTrace(event) {
    window.postMessage(
      { source, type: 'TRACE_EVENT', event: { id: createId(), ...event } },
      '*',
    )
  }

  function createId() {
    return typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `trace-${Date.now()}-${Math.random().toString(36).slice(2)}`
  }
})()
