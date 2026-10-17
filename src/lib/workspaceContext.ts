import { createContext, useContext } from 'react'
import { getActiveWorkspaceId } from './workspace'

export const WorkspaceContext = createContext<string | null>(null)

// The active workspace for components that are not handed one explicitly.
export function useWorkspaceId() {
  return useContext(WorkspaceContext) ?? getActiveWorkspaceId()
}
