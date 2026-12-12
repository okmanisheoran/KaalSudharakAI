const dashboardUrl = 'http://localhost:5173/'
const toggleButton = document.getElementById('record-toggle')
const toggleLabel = document.getElementById('toggle-label')
const dashboardButton = document.getElementById('open-dashboard')
const tabTitle = document.getElementById('tab-title')
const stateLabel = document.getElementById('state-label')
const recordingIndicator = document.getElementById('recording-indicator')
const popupStatus = document.getElementById('popup-status')

let activeTabId = null
let isRecording = false

toggleButton.addEventListener('click', () => {
  void toggleRecording()
})

dashboardButton.addEventListener('click', () => {
  void chrome.tabs.create({ url: dashboardUrl })
})

void initialize()

async function initialize() {
  try {
    const [activeTab] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    })
    if (!Number.isInteger(activeTab?.id)) {
      throw new Error('No active tab is available.')
    }

    activeTabId = activeTab.id
    tabTitle.textContent = activeTab.title || safeHost(activeTab.url)
    toggleButton.disabled = false

    const key = recordingKey(activeTabId)
    const stored = await chrome.storage.session.get(key)
    isRecording = stored[key] === true
    if (isRecording) {
      await prepareTab(activeTabId)
      await sendRecordingState(activeTabId, true)
    }
    renderState()
  } catch {
    tabTitle.textContent = 'This page cannot be recorded'
    toggleButton.disabled = true
    popupStatus.textContent =
      'Open a regular website tab, then choose Record Current Tab.'
  }
}

async function toggleRecording() {
  if (!Number.isInteger(activeTabId)) {
    return
  }

  popupStatus.textContent = ''
  const nextState = !isRecording
  try {
    if (nextState) {
      await prepareTab(activeTabId)
      await sendRecordingState(activeTabId, true)
      await chrome.storage.session.set({
        [recordingKey(activeTabId)]: true,
      })
    } else {
      await chrome.storage.session.set({
        [recordingKey(activeTabId)]: false,
      })
      await sendRecordingState(activeTabId, false)
    }
    isRecording = nextState
    renderState()
  } catch {
    isRecording = false
    await chrome.storage.session.set({
      [recordingKey(activeTabId)]: false,
    })
    renderState()
    popupStatus.textContent =
      'Chrome blocked injection on this page. Try a regular website tab.'
  }
}

async function prepareTab(tabId) {
  await chrome.scripting.executeScript({
    target: { tabId },
    world: 'MAIN',
    files: ['injected.js'],
  })
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ['content.js'],
  })
}

async function sendRecordingState(tabId, enabled) {
  await chrome.tabs.sendMessage(tabId, {
    type: 'KAAL_SET_RECORDING',
    enabled,
  })
}

function renderState() {
  toggleLabel.textContent = isRecording
    ? 'Stop Recording'
    : 'Record Current Tab'
  stateLabel.textContent = isRecording ? 'RECORDING' : 'OFF'
  stateLabel.classList.toggle('is-recording', isRecording)
  recordingIndicator.classList.toggle('is-recording', isRecording)
  toggleButton.classList.toggle('is-recording', isRecording)
}

function recordingKey(tabId) {
  return `recording:${tabId}`
}

function safeHost(rawUrl) {
  try {
    return new URL(rawUrl).host
  } catch {
    return 'Current tab'
  }
}
