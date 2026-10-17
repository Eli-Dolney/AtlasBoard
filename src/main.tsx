import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import App from './features/shared/WorkspaceApp'
import { startLocalReminders } from './lib/reminders'
import { ensureStarterData } from './lib/seed'
import { initTheme } from './lib/theme'
import { requestPersistentStorage } from './lib/storage'
import { startDesktopBackups } from './lib/desktopBackup'
import { pruneOrphanAttachments } from './lib/attachments'
import { bootSync } from './lib/sync/syncManager'
import { getActiveWorkspaceId } from './lib/workspace'

initTheme()

void ensureStarterData().then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>
  )
  // Ask the browser not to evict local data, then start desktop backups when
  // running inside the Electron app (no-op in a browser tab).
  void requestPersistentStorage()
  startDesktopBackups()
  void bootSync()
  // Images removed from pages linger for a day, then get cleaned up.
  window.setTimeout(() => void pruneOrphanAttachments(getActiveWorkspaceId()).catch(() => undefined), 30_000)
})

if ('Notification' in window) {
  if (Notification.permission === 'granted') startLocalReminders()
}

if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`)
  })
}
