import FocusClock from '../features/focus/FocusClock'
export function PomodoroTimer({
  workspaceId,
  isOpen,
  onClose,
  onMinimize,
}: {
  workspaceId: string
  isOpen: boolean
  onClose: () => void
  onMinimize?: () => void
}) {
  if (!isOpen) return null
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label="Focus timer"
        onClick={e => e.stopPropagation()}
        style={{ maxWidth: 680 }}
      >
        <div className="modal-header">
          <h2>Your focus space</h2>
          <button className="btn btn-ghost" onClick={onMinimize ?? onClose}>
            Minimize · timer keeps running
          </button>
        </div>
        <FocusClock workspaceId={workspaceId} />
      </div>
    </div>
  )
}
