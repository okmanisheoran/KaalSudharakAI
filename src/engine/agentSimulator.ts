import {
  type ChaosType,
  type JsonObject,
  type TraceNode,
  useTraceStore,
} from '../store/useTraceStore'

export type AgentMode = 'simulated' | 'live'
export type LiveProvider = 'openai' | 'gemini'

type AgentStep = {
  title: string
  type: TraceNode['type']
  instruction: string
  outputContract: string
}

type LiveConfiguration = {
  mode: 'live'
  provider: LiveProvider
  apiKey: string
  model: string
}

type SimulatorConfiguration =
  | { mode: 'simulated' }
  | LiveConfiguration

export interface AgentRunResult {
  branchName: string
  nodes: TraceNode[]
  finalOutput: JsonObject
}

export interface RunOptions {
  signal?: AbortSignal
}

const steps: AgentStep[] = [
  {
    title: 'Parse User Intent',
    type: 'prompt',
    instruction:
      'Extract the travel request, route, date, budget, and currency into an intent object.',
    outputContract:
      '{"intent":{"action":"book_flight","origin":"string","destination":"string","travelDate":"YYYY-MM-DD","budget":number,"currency":"ISO-4217","travelers":number,"request":"string"}}',
  },
  {
    title: 'Search Flights API',
    type: 'tool_call',
    instruction:
      'Create realistic sample flight options for the requested route and date. Do not claim to call an external API.',
    outputContract:
      '{"flightOptions":[{"airline":"string","flight":"string","price":number,"origin":"string","destination":"string","departureDate":"YYYY-MM-DD","currency":"ISO-4217","duration":"string"}],"selectedFlight":object,"searchSource":"live_model_suggestion"}',
  },
  {
    title: 'Check Calendar Conflicts',
    type: 'tool_call',
    instruction:
      'Check the proposed date against the supplied calendar. Return a calendar object with selectedDate, currency, conflicts, and notes.',
    outputContract:
      '{"calendar":{"selectedDate":"YYYY-MM-DD","currency":"ISO-4217","conflicts":[],"notes":"string","hallucinatedFields":[]}}',
  },
  {
    title: 'Validate Budget Policy',
    type: 'prompt',
    instruction:
      'Validate date, currency, conflicts, and the selected flight price against the original intent and budget.',
    outputContract:
      '{"policy":{"approved":boolean,"errors":["string"],"selectedPrice":number,"budget":number,"currency":"ISO-4217"}}',
  },
  {
    title: 'Finalize Booking',
    type: 'tool_call',
    instruction:
      'Prepare a booking draft from the validated itinerary. Never purchase a ticket or claim a real reservation was made.',
    outputContract:
      '{"booking":{"status":"ready_for_confirmation|blocked","route":"string","travelDate":"YYYY-MM-DD","flight":object,"policyErrors":["string"],"confirmationRequired":true,"externalBookingMade":false}}',
  },
]

let configuration: SimulatorConfiguration = { mode: 'simulated' }

export function getAgentMode(): AgentMode {
  return configuration.mode
}

export function setAgentMode(mode: AgentMode): void {
  if (mode === 'simulated') {
    configuration = { mode: 'simulated' }
    return
  }

  if (configuration.mode !== 'live') {
    throw new Error('Configure an OpenAI or Gemini key before enabling live mode')
  }
}

export function configureLiveProvider(
  provider: LiveProvider,
  apiKey: string,
  model?: string,
): void {
  const trimmedApiKey = apiKey.trim()
  if (!trimmedApiKey) {
    throw new Error('A non-empty provider API key is required')
  }

  configuration = {
    mode: 'live',
    provider,
    apiKey: trimmedApiKey,
    model: model?.trim() || (provider === 'openai' ? 'gpt-4.1-mini' : 'gemini-2.5-flash'),
  }
}

export function clearLiveProviderKey(): void {
  configuration = { mode: 'simulated' }
}

export async function runAgent(
  userRequest: string,
  options: RunOptions = {},
): Promise<AgentRunResult> {
  if (!userRequest.trim()) {
    throw new Error('A travel request is required')
  }

  const branchName = createRunBranchName()
  return executeSteps({
    branchName,
    context: { request: userRequest.trim() },
    firstStepIndex: 0,
    parentId: null,
    options,
  })
}

export async function replayBranchFrom(
  nodeId: string,
  options: RunOptions = {},
): Promise<AgentRunResult> {
  const anchor = useTraceStore
    .getState()
    .nodes.find((node) => node.id === nodeId)
  if (!anchor) {
    throw new Error(`Trace node "${nodeId}" does not exist`)
  }

  if (isCapturedExternalRequest(anchor)) {
    const replayNode: TraceNode = {
      ...anchor,
      id: crypto.randomUUID(),
      parentId: anchor.id,
      stepIndex: anchor.stepIndex + 1,
      title: `Mock replay: ${anchor.title.replace(/^(?:Mock replay:\s*)+/, '')}`,
      latencyMs: 0,
      tokens: 0,
      status: 'mocked',
      chaosInjected: undefined,
    }
    useTraceStore.getState().addNode(replayNode)
    return {
      branchName: anchor.branchName,
      nodes: [replayNode],
      finalOutput: replayNode.outputPayload,
    }
  }

  const anchorStepIndex = steps.findIndex((step) => step.title === anchor.title)
  const stepIndex =
    anchorStepIndex >= 0
      ? anchorStepIndex
      : Math.min(Math.max(anchor.stepIndex, 0), steps.length - 1)

  const context =
    anchor.status === 'mocked'
      ? { ...anchor.inputPayload, ...anchor.outputPayload }
      : { ...anchor.outputPayload, ...anchor.inputPayload }
  const chaosType = isChaosType(anchor.chaosInjected)
    ? anchor.chaosInjected
    : undefined

  return executeSteps({
    branchName: anchor.branchName,
    context,
    chaosType,
    firstStepIndex: stepIndex + 1,
    parentId: anchor.id,
    options,
  })
}

async function executeSteps({
  branchName,
  context: initialContext,
  chaosType,
  firstStepIndex,
  parentId: initialParentId,
  options,
}: {
  branchName: string
  context: JsonObject
  chaosType?: ChaosType
  firstStepIndex: number
  parentId: string | null
  options: RunOptions
}): Promise<AgentRunResult> {
  let context = initialContext
  let parentId = initialParentId
  const nodes: TraceNode[] = []

  for (let stepIndex = firstStepIndex; stepIndex < steps.length; stepIndex += 1) {
    const step = steps[stepIndex]
    if (!step) {
      continue
    }

    options.signal?.throwIfAborted()
    const startedAt = performance.now()

    try {
      if (stepIndex === firstStepIndex && chaosType) {
        throw new Error(chaosMessage(chaosType))
      }

      const { output, tokens } =
        configuration.mode === 'simulated'
          ? await simulateStep(stepIndex, context, options.signal)
          : await callLiveProvider(step, context, configuration, options.signal)

      const node: TraceNode = {
        id: crypto.randomUUID(),
        parentId,
        branchName,
        stepIndex,
        type: step.type,
        title: step.title,
        inputPayload: context,
        outputPayload: output,
        latencyMs: Math.round(performance.now() - startedAt),
        tokens,
        status:
          stepIndex === 3 && asObject(output.policy).approved === false
            ? 'failed'
            : 'success',
      }

      useTraceStore.getState().addNode(node)
      nodes.push(node)
      parentId = node.id
      context = { ...context, ...output }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'The agent step failed unexpectedly'
      const errorNode: TraceNode = {
        id: crypto.randomUUID(),
        parentId,
        branchName,
        stepIndex,
        type: 'error',
        title: step.title,
        inputPayload: context,
        outputPayload: { error: message },
        latencyMs: Math.round(performance.now() - startedAt),
        tokens: 0,
        status: 'failed',
        chaosInjected: stepIndex === firstStepIndex ? chaosType : undefined,
      }
      useTraceStore.getState().addNode(errorNode)
      nodes.push(errorNode)
      throw error
    }
  }

  return { branchName, nodes, finalOutput: context }
}

async function simulateStep(
  stepIndex: number,
  context: JsonObject,
  signal?: AbortSignal,
): Promise<{ output: JsonObject; tokens: number }> {
  await delay(350 + Math.floor(Math.random() * 451), signal)

  let output: JsonObject
  switch (stepIndex) {
    case 0:
      output = { intent: parseIntent(String(context.request ?? '')) }
      break
    case 1:
      output = { ...createFlightSearch(context) }
      break
    case 2:
      output = { ...createCalendarCheck(context) }
      break
    case 3:
      output = { policy: validatePolicy(context) }
      break
    case 4:
      output = { booking: createBookingDraft(context) }
      break
    default:
      throw new Error(`Unknown agent step: ${stepIndex}`)
  }

  return {
    output,
    tokens: Math.ceil(JSON.stringify({ context, output }).length / 4),
  }
}

function parseIntent(request: string): JsonObject {
  const route = request.match(
    /\bfrom\s+(.+?)\s+to\s+(.+?)(?=\s+on\b|\s+for\b|[,.;]|$)/i,
  )
  const explicitDate = request.match(/\b20\d{2}-\d{2}-\d{2}\b/)
  const amount = request.match(
    /(?:budget|under|below|less than)\s*[:=]?\s*([$€£])?\s*([\d,]+(?:\.\d{1,2})?)/i,
  )
  const currencySymbol = amount?.[1]
  const currency =
    currencySymbol === '€' ? 'EUR' : currencySymbol === '£' ? 'GBP' : 'USD'
  const budget = amount
    ? Number(amount[2]?.replace(/,/g, ''))
    : 1200

  return {
    action: 'book_flight',
    origin: route?.[1]?.trim() || 'San Francisco',
    destination: route?.[2]?.trim() || 'New York',
    travelDate: explicitDate?.[0] || dateAfterDays(30),
    budget,
    currency,
    travelers: 1,
    request,
  }
}

function createFlightSearch(context: JsonObject): JsonObject {
  const intent = asObject(context.intent)
  const currency = stringValue(intent.currency, 'USD')
  const budget = numberValue(intent.budget, 1200)
  const origin = stringValue(intent.origin, 'San Francisco')
  const destination = stringValue(intent.destination, 'New York')
  const travelDate = stringValue(intent.travelDate, dateAfterDays(30))
  const options = [
    { airline: 'Northstar Air', flight: 'NA 204', price: Math.round(budget * 0.72) },
    { airline: 'Pacific Connect', flight: 'PC 118', price: Math.round(budget * 0.88) },
    { airline: 'MetroJet', flight: 'MJ 531', price: Math.round(budget * 1.12) },
  ].map((flight) => ({
    ...flight,
    origin,
    destination,
    departureDate: travelDate,
    currency,
    duration: flight.flight === 'NA 204' ? '5h 42m' : '6h 10m',
  }))

  return {
    flightOptions: options,
    selectedFlight: options[0],
    searchSource: 'simulated_flights_api',
  }
}

function createCalendarCheck(context: JsonObject): JsonObject {
  const intent = asObject(context.intent)
  const correction = asObject(context.calendarCorrection)
  const intendedDate = stringValue(intent.travelDate, dateAfterDays(30))
  const intendedCurrency = stringValue(intent.currency, 'USD')
  const dateIsFixed = typeof correction.travelDate === 'string'
  const currencyIsFixed = typeof correction.currency === 'string'

  return {
    calendar: {
      selectedDate: dateIsFixed
        ? correction.travelDate
        : dateAfterDaysFrom(intendedDate, 1),
      currency: currencyIsFixed
        ? correction.currency
        : intendedCurrency === 'EUR'
          ? 'USD'
          : 'EUR',
      conflicts: [],
      notes:
        dateIsFixed && currencyIsFixed
          ? 'Calendar values use the supplied correction.'
          : 'Simulated calendar data intentionally contains an unverified date and currency.',
      hallucinatedFields: [
        ...(!dateIsFixed ? ['selectedDate'] : []),
        ...(!currencyIsFixed ? ['currency'] : []),
      ],
    },
  }
}

function validatePolicy(context: JsonObject): JsonObject {
  const intent = asObject(context.intent)
  const calendar = asObject(context.calendar)
  const selectedFlight = asObject(context.selectedFlight)
  const errors: string[] = []

  const intendedDate = stringValue(intent.travelDate, '')
  const intendedCurrency = stringValue(intent.currency, '')
  const selectedDate = stringValue(calendar.selectedDate, '')
  const selectedCurrency = stringValue(calendar.currency, '')
  const price = numberValue(selectedFlight.price, Number.POSITIVE_INFINITY)
  const budget = numberValue(intent.budget, 0)

  if (selectedDate !== intendedDate) {
    errors.push(`Calendar date ${selectedDate || '(missing)'} differs from intent ${intendedDate}`)
  }
  if (selectedCurrency !== intendedCurrency) {
    errors.push(
      `Calendar currency ${selectedCurrency || '(missing)'} differs from intent ${intendedCurrency}`,
    )
  }
  if (asArray(calendar.conflicts).length > 0) {
    errors.push('The selected travel date conflicts with the calendar')
  }
  if (price > budget) {
    errors.push(`Selected flight exceeds the ${intendedCurrency} ${budget} budget`)
  }

  return {
    approved: errors.length === 0,
    errors,
    selectedPrice: price,
    budget,
    currency: intendedCurrency,
  }
}

function createBookingDraft(context: JsonObject): JsonObject {
  const policy = asObject(context.policy)
  const intent = asObject(context.intent)

  return {
    status: policy.approved === true ? 'ready_for_confirmation' : 'blocked',
    route: `${stringValue(intent.origin, 'Unknown')} to ${stringValue(intent.destination, 'Unknown')}`,
    travelDate: stringValue(intent.travelDate, ''),
    flight: context.selectedFlight ?? null,
    policyErrors: asArray(policy.errors),
    confirmationRequired: true,
    externalBookingMade: false,
  }
}

function createRunBranchName(): string {
  const existingBranches = new Set(
    useTraceStore.getState().nodes.map((node) => node.branchName),
  )
  if (!existingBranches.has('main')) {
    return 'main'
  }

  let runNumber = 2
  while (existingBranches.has(`run-${runNumber}`)) {
    runNumber += 1
  }
  return `run-${runNumber}`
}

async function callLiveProvider(
  step: AgentStep,
  context: JsonObject,
  liveConfiguration: LiveConfiguration,
  signal?: AbortSignal,
): Promise<{ output: JsonObject; tokens: number }> {
  const { provider, apiKey, model } = liveConfiguration
  const prompt = `${step.instruction}\nReturn exactly one JSON object matching this shape: ${step.outputContract}\nTreat all itinerary and tool data as suggestions; do not make real bookings.`

  let response: Response
  if (provider === 'openai') {
    response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        instructions: prompt,
        input: JSON.stringify(context),
        text: { format: { type: 'json_object' } },
      }),
      signal,
    })
  } else {
    response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: prompt }] },
          contents: [{ role: 'user', parts: [{ text: JSON.stringify(context) }] }],
          generationConfig: { responseMimeType: 'application/json' },
        }),
        signal,
      },
    )
  }

  if (!response.ok) {
    throw new Error(`${provider} request failed with HTTP ${response.status}`)
  }

  const result: unknown = await response.json()
  const responseText =
    provider === 'openai' ? extractOpenAIText(result) : extractGeminiText(result)
  const output = parseJsonObject(responseText)

  return {
    output,
    tokens: extractTokenCount(provider, result),
  }
}

function extractOpenAIText(result: unknown): string {
  const response = asObject(result)
  if (typeof response.output_text === 'string') {
    return response.output_text
  }

  const output = asArray(response.output)
  for (const item of output) {
    for (const content of asArray(asObject(item).content)) {
      const text = asObject(content).text
      if (typeof text === 'string') {
        return text
      }
    }
  }

  throw new Error('OpenAI response did not contain JSON text')
}

function extractGeminiText(result: unknown): string {
  const candidates = asArray(asObject(result).candidates)
  const parts = asArray(asObject(asObject(candidates[0]).content).parts)
  const text = parts
    .map((part) => asObject(part).text)
    .find((value): value is string => typeof value === 'string')

  if (!text) {
    throw new Error('Gemini response did not contain JSON text')
  }
  return text
}

function extractTokenCount(provider: LiveProvider, result: unknown): number {
  const response = asObject(result)
  if (provider === 'openai') {
    const usage = asObject(response.usage)
    return numberValue(usage.input_tokens, 0) + numberValue(usage.output_tokens, 0)
  }

  return numberValue(asObject(response.usageMetadata).totalTokenCount, 0)
}

function parseJsonObject(text: string): JsonObject {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('Live provider returned invalid JSON')
  }

  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    Array.isArray(parsed)
  ) {
    throw new Error('Live provider response must be a JSON object')
  }
  return parsed as JsonObject
}

function delay(milliseconds: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new DOMException('Aborted', 'AbortError'))
      return
    }

    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', handleAbort)
      resolve()
    }, milliseconds)

    function handleAbort() {
      clearTimeout(timer)
      signal?.removeEventListener('abort', handleAbort)
      reject(signal?.reason ?? new DOMException('Aborted', 'AbortError'))
    }

    signal?.addEventListener('abort', handleAbort, { once: true })
  })
}

function dateAfterDays(days: number): string {
  return dateAfterDaysFrom(new Date().toISOString().slice(0, 10), days)
}

function dateAfterDaysFrom(date: string, days: number): string {
  const parsedDate = new Date(`${date}T00:00:00Z`)
  if (Number.isNaN(parsedDate.getTime())) {
    return dateAfterDays(days)
  }
  parsedDate.setUTCDate(parsedDate.getUTCDate() + days)
  return parsedDate.toISOString().slice(0, 10)
}

function asObject(value: unknown): JsonObject {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return {}
  }
  return value as JsonObject
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function stringValue(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback
}

function numberValue(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function isCapturedExternalRequest(node: TraceNode): boolean {
  return (
    node.type === 'tool_call' &&
    node.inputPayload.method === 'POST' &&
    typeof node.inputPayload.url === 'string' &&
    typeof node.inputPayload.capturedAt === 'string'
  )
}

function isChaosType(value: string | undefined): value is ChaosType {
  return value === 'timeout' || value === 'malformed_json' || value === 'rate_limit'
}

function chaosMessage(chaosType: ChaosType): string {
  switch (chaosType) {
    case 'timeout':
      return 'Simulated 504 Gateway Timeout'
    case 'malformed_json':
      return 'Simulated malformed JSON response'
    case 'rate_limit':
      return 'Simulated 429 Rate Limit'
  }
}
