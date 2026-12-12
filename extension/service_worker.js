const dashboardPatterns = [
  'http://localhost/*',
  'http://127.0.0.1/*',
  'https://okmanisheoran.github.io/*',
]

chrome.runtime.onMessage.addListener((message, sender) => {
  if (message?.type !== 'KAAL_CAPTURED_FETCH' || !isTraceEvent(message.event)) {
    return
  }

  void forwardToDashboards(message.event, sender.tab?.id ?? null)
})

chrome.tabs.onRemoved.addListener((tabId) => {
  void chrome.storage.session.remove(`recording:${tabId}`)
})

async function forwardToDashboards(event, sourceTabId) {
  const dashboardTabs = (await chrome.tabs.query({ url: dashboardPatterns })).filter(
    (tab) => tab.title === 'KaalSudharak - Agent Trace Workbench',
  )
  await Promise.all(
    dashboardTabs
      .filter((tab) => Number.isInteger(tab.id))
      .map((tab) =>
        chrome.tabs
          .sendMessage(tab.id, {
            type: 'KAAL_DASHBOARD_TRACE',
            event,
            sourceTabId,
          })
          .catch(() => {}),
      ),
  )
}

function isTraceEvent(event) {
  return (
    event &&
    typeof event === 'object' &&
    event.method === 'POST' &&
    typeof event.url === 'string' &&
    typeof event.latencyMs === 'number' &&
    Number.isFinite(event.latencyMs) &&
    event.latencyMs >= 0
  )
}
