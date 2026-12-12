import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

export type JsonObject = Record<string, unknown>

export interface TraceNode {
  id: string
  parentId: string | null
  branchName: string
  stepIndex: number
  type: 'prompt' | 'tool_call' | 'llm_response' | 'error'
  title: string
  inputPayload: JsonObject
  outputPayload: JsonObject
  latencyMs: number
  tokens: number
  status: 'success' | 'failed' | 'mocked'
  chaosInjected?: string
}

export type ChaosType = 'timeout' | 'malformed_json' | 'rate_limit'

interface TraceStore {
  nodes: TraceNode[]
  selectedNodeId: string | null
  addNode: (node: TraceNode) => void
  selectNode: (id: string) => void
  forkFromNode: (
    nodeId: string,
    modifiedInput: JsonObject,
    mockOutputOverride?: JsonObject,
  ) => TraceNode
  injectChaos: (nodeId: string, chaosType: ChaosType) => void
  resetSession: () => void
}

export const useTraceStore = create<TraceStore>()(
  persist(
    (set, get) => ({
      nodes: [],
      selectedNodeId: null,
      addNode: (node) => {
        if (get().nodes.some((existingNode) => existingNode.id === node.id)) {
          throw new Error(`Trace node "${node.id}" already exists`)
        }

        set((state) => ({
          nodes: [...state.nodes, node],
          selectedNodeId: node.id,
        }))
      },
      selectNode: (id) => {
        if (!get().nodes.some((node) => node.id === id)) {
          throw new Error(`Trace node "${id}" does not exist`)
        }

        set({ selectedNodeId: id })
      },
      forkFromNode: (nodeId, modifiedInput, mockOutputOverride) => {
        const { nodes } = get()
        const sourceNode = nodes.find((node) => node.id === nodeId)
        if (!sourceNode) {
          throw new Error(`Trace node "${nodeId}" does not exist`)
        }

        const branchNames = new Set(nodes.map((node) => node.branchName))
        let branchIndex = branchNames.size
        while (branchNames.has(`branch-${branchIndex}`)) {
          branchIndex += 1
        }

        const forkedNode: TraceNode = {
          ...sourceNode,
          id: crypto.randomUUID(),
          parentId: sourceNode.id,
          branchName: `branch-${branchIndex}`,
          stepIndex: sourceNode.stepIndex,
          inputPayload: modifiedInput,
          outputPayload: mockOutputOverride ?? sourceNode.outputPayload,
          status: mockOutputOverride ? 'mocked' : sourceNode.status,
          chaosInjected: sourceNode.chaosInjected,
        }

        set((state) => ({
          nodes: [...state.nodes, forkedNode],
          selectedNodeId: forkedNode.id,
        }))

        return forkedNode
      },
      injectChaos: (nodeId, chaosType) => {
        if (!get().nodes.some((node) => node.id === nodeId)) {
          throw new Error(`Trace node "${nodeId}" does not exist`)
        }

        set((state) => ({
          nodes: state.nodes.map((node) =>
            node.id === nodeId ? { ...node, chaosInjected: chaosType } : node,
          ),
        }))
      },
      resetSession: () => set({ nodes: [], selectedNodeId: null }),
    }),
    {
      name: 'trace-session',
      storage: createJSONStorage(() => sessionStorage),
      partialize: (state) => ({
        nodes: state.nodes,
        selectedNodeId: state.selectedNodeId,
      }),
    },
  ),
)
