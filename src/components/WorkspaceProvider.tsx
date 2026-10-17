import type { ReactNode } from 'react'
import { WorkspaceContext } from '../lib/workspaceContext'

export function WorkspaceProvider({ workspaceId, children }: { workspaceId: string; children: ReactNode }) {
  return <WorkspaceContext.Provider value={workspaceId}>{children}</WorkspaceContext.Provider>
}
