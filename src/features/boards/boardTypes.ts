import type { Node } from '@reactflow/core'

// Shared types for the mind-map canvas and its panels.
export type BoardCanvasProps = {
  boardId: string
  workspaceId: string
  areaId?: string
  onOpenTools?: (tab: 'kanban' | 'tables' | 'calendar' | 'notes' | 'docs' | 'goals') => void
  // From the address: a node to centre on, or a template to apply, once loaded.
  focusNodeId?: string
  templateId?: string
  onHashConsumed?: () => void
}

// Node data interface for type safety
export interface NodeData {
  label?: string
  text?: string
  color?: string
  shape?: string
  fontSize?: number
  collapsed?: boolean
  editing?: boolean
  columns?: KanbanColumn[]
  events?: TimelineEvent[]
  matrixData?: MatrixNodeData
  items?: ChecklistItem[]
  areaId?: string
  linkedTaskId?: string
  linkedEventId?: string
  linkedNoteId?: string
  linkedDocId?: string
  linkedGoalId?: string
  linkedProjectId?: string
  linkedIdeaId?: string
  // Another mind map this node opens.
  linkedBoardId?: string
  // Border / accent colour of the branch this node belongs to.
  borderColor?: string
  // 'root' paints the node in the theme's strongest contrast until a colour is picked.
  tone?: 'root'
  // Sibling order (kept by the outline) and the layout last used on this map (root only).
  order?: number
  layout?: string
  // Checklist title.
  title?: string
}
export type CanvasNode = Node<NodeData> & { selected: boolean }

// Supporting interfaces
export interface KanbanColumn {
  id: string
  title: string
  items: KanbanItem[]
}

export interface KanbanItem {
  id: string
  title: string
  priority?: 'low' | 'medium' | 'high'
  assignee?: string
}

export interface TimelineEvent {
  id: string
  title: string
  date: string
  description?: string
  type: 'milestone' | 'task' | 'deadline'
  status?: 'pending' | 'in-progress' | 'completed'
  assignee?: string
}

export interface MatrixNodeData {
  title: string
  rows: string[]
  columns: string[]
  cells: MatrixCell[][]
}

export interface MatrixCell {
  id: string
  content: string
  priority?: 'low' | 'medium' | 'high'
  category?: string
}

export interface ChecklistItem {
  id: string
  text: string
  done: boolean
}
