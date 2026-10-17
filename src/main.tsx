import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './features/shared/WorkspaceApp'
import { startLocalReminders } from './lib/reminders'
import { ensureStarterData } from './lib/seed'
import { initTheme } from './lib/theme'

initTheme()

void ensureStarterData().then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>
  )
})

if ('Notification' in window) {
  if (Notification.permission === 'granted') startLocalReminders()
}

if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`)
  })
}
