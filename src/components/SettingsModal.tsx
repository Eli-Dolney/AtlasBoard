import React, { useEffect, useRef, useState } from 'react'
import { formatBytes, getStorageStatus, requestPersistentStorage, type StorageStatus } from '../lib/storage'
import { buildMarkdownArchive } from '../lib/exportAll'
import { downloadBlob } from '../lib/markdown'
import { chooseDesktopBackupFolder, getDesktopBackupInfo, isDesktopApp, revealDesktopBackupFolder, runDesktopBackup, type DesktopBackupInfo } from '../lib/desktopBackup'
import { disableSync, enableBrowserFolder, enableElectronFolder, enableServerSync, probeServer, resumeBrowserFolder, setDeviceName, syncNow, useSyncStatus } from '../lib/sync/syncManager'
import type { ServerProbe } from '../lib/sync/serverSync'
import { createWorkspace, deleteWorkspace, listWorkspaces, updateWorkspace, workspaceCounts } from '../lib/workspace'
import '../components/workspace-switcher.css'
import { db } from '../lib/db'
import { ACCENT_PRESETS, applyAccent, applyTheme, getStoredAccent, getStoredTheme, isDarkActive, type AccentPreference, type ThemePreference } from '../lib/theme'
import { createSafetyBackup, getSafetyBackupMeta, restoreLatestSafetyBackup, importWorkspaceBackup } from '../lib/safetyBackup'
import 'dexie-export-import'
import { useLiveQuery } from 'dexie-react-hooks'

type SettingsTab = 'data' | 'areas' | 'appearance' | 'about' | 'workspaces'

interface SettingsModalProps {
  isOpen: boolean
  onClose: () => void
  workspaceId: string
  onSwitchWorkspace: (id: string) => void
  initialTab?: SettingsTab
}

export function SettingsModal({ isOpen, onClose, workspaceId, onSwitchWorkspace, initialTab = 'data' }: SettingsModalProps) {
  const [isExporting, setIsExporting] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const [backupMeta, setBackupMeta] = useState(() => getSafetyBackupMeta())
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab)
  const [theme, setTheme] = useState<ThemePreference>(() => getStoredTheme())
  const [accent, setAccent] = useState<AccentPreference>(() => getStoredAccent())
  const chooseAccent = (next: AccentPreference) => {
    setAccent(next)
    applyAccent(next)
  }
  const fileInputRef = useRef<HTMLInputElement>(null)
  const areas = useLiveQuery(() => db.areas.where('workspaceId').equals(workspaceId).sortBy('sort'), [workspaceId], [])
  const player = useLiveQuery(() => db.playerProfiles.where('workspaceId').equals(workspaceId).first(), [workspaceId], undefined)
  const workspaces = useLiveQuery(listWorkspaces, [], [])
  const counts = useLiveQuery(async () => Object.fromEntries(await Promise.all((await listWorkspaces()).map(async w => [w.id, await workspaceCounts(w.id)]))), [], {} as Record<string, { boards: number; tasks: number; notes: number; docs: number }>)
  const [newWorkspace, setNewWorkspace] = useState({ name: '', starter: false })
  const [storage, setStorage] = useState<StorageStatus | null>(null)
  const [desktop, setDesktop] = useState<DesktopBackupInfo | null>(null)
  const [busy, setBusy] = useState<'markdown' | 'desktop' | 'protect' | 'sync' | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const sync = useSyncStatus()
  const [syncNotice, setSyncNotice] = useState<string | null>(null)
  const [server, setServer] = useState<ServerProbe | null>(null)
  const runSync = async (job: () => Promise<unknown>) => {
    setBusy('sync')
    setSyncNotice(null)
    try {
      await job()
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setSyncNotice(error instanceof Error ? error.message : 'Sync could not be set up.')
    } finally {
      setBusy(null)
    }
  }

  useEffect(() => {
    if (!isOpen) return
    let cancelled = false
    void getStorageStatus().then(status => !cancelled && setStorage(status))
    if (isDesktopApp()) void getDesktopBackupInfo().then(info => !cancelled && setDesktop(info))
    void probeServer().then(probe => !cancelled && setServer(probe))
    return () => {
      cancelled = true
    }
  }, [isOpen])

  if (!isOpen) return null

  const handleProtectStorage = async () => {
    setBusy('protect')
    try {
      await requestPersistentStorage()
      setStorage(await getStorageStatus())
    } finally {
      setBusy(null)
    }
  }

  const handleMarkdownExport = async () => {
    setBusy('markdown')
    setNotice(null)
    try {
      const { blob, summary, files } = await buildMarkdownArchive(workspaceId)
      downloadBlob(`atlas-export-${new Date().toISOString().slice(0, 10)}.zip`, blob)
      const parts = Object.entries(summary).map(([key, value]) => `${value} ${key}`)
      setNotice(`Bundled ${files} files: ${parts.join(', ') || 'nothing to export yet'}.`)
    } catch (error) {
      console.error('Markdown export failed:', error)
      setNotice('The Markdown export failed. See the console for details.')
    } finally {
      setBusy(null)
    }
  }

  const handleDesktopBackupNow = async () => {
    setBusy('desktop')
    setNotice(null)
    try {
      await runDesktopBackup()
      setDesktop(await getDesktopBackupInfo())
    } catch (error) {
      console.error('Desktop backup failed:', error)
      setNotice(error instanceof Error ? error.message : 'The backup could not be written.')
    } finally {
      setBusy(null)
    }
  }

  const handleChooseBackupFolder = async () => {
    const info = await chooseDesktopBackupFolder()
    if (info) setDesktop(info)
  }

  const handleExport = async () => {
    try {
      setIsExporting(true)
      const meta = await createSafetyBackup('manual', true)
      setBackupMeta(meta)
    } catch (error) {
      console.error('Export failed:', error)
      alert('Export failed. See console for details.')
    } finally {
      setIsExporting(false)
    }
  }

  const handleImportClick = () => {
    fileInputRef.current?.click()
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (!confirm('Restore this copy here? Atlas will first make a rescue backup of everything currently in this browser.')) {
      if (fileInputRef.current) fileInputRef.current.value = ''
      return
    }

    try {
      setIsImporting(true)
      const meta = await createSafetyBackup('before-import')
      setBackupMeta(meta)
      await importWorkspaceBackup(file)
      alert('Copy restored. Your rescue backup is still available in Settings.')
      window.location.reload()
    } catch (error) {
      console.error('Import failed:', error)
      alert('Import failed. See console for details.')
    } finally {
      setIsImporting(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const handleRestoreSafetyBackup = async () => {
    if (!confirm('Go back to the most recent rescue backup? A new rescue backup will be made first.')) return
    try {
      setIsImporting(true)
      await restoreLatestSafetyBackup()
      alert('Rescue backup restored. Reloading…')
      window.location.reload()
    } catch (error) {
      console.error('Safety restore failed:', error)
      alert(error instanceof Error ? error.message : 'The rescue backup could not be restored.')
    } finally {
      setIsImporting(false)
    }
  }

  const handleResetData = async () => {
    const confirm1 = confirm('⚠️ This will delete ALL your data including boards, tasks, and tables.\n\nThis cannot be undone. Are you sure?')
    if (!confirm1) return

    const confirm2 = confirm('🚨 FINAL WARNING: All data will be permanently deleted.\n\nType "DELETE" in the next prompt to confirm.')
    if (!confirm2) return

    const typed = prompt('Type DELETE to confirm:')
    if (typed !== 'DELETE') {
      alert('Cancelled. Your data is safe.')
      return
    }

    try {
      const meta = await createSafetyBackup('before-reset', true)
      setBackupMeta(meta)
      // Delete all data from all tables after making a recoverable copy.
      await db.boards.clear()
      await db.lists.clear()
      await db.tasks.clear()
      await db.tableMetas.clear()
      await db.tableColumns.clear()
      await db.tableRows.clear()
      await db.templates.clear()
      await db.workspaces.clear()
      await db.notes.clear()
      await db.docs.clear()
      await db.habits.clear()
      await db.habitLogs.clear()
      await db.goals.clear()
      await db.milestones.clear()
      await db.focusSessions.clear()
      await db.areas.clear()
      await db.calendarEvents.clear()
      await db.playerProfiles.clear()
      await db.rewardActivities.clear()
      await db.achievementProgress.clear()
      await db.attachments.clear()
      await db.taskLabels.clear()
      await db.views.clear()
      await db.weeklyPlans.clear()

      // Clear the welcome shown flag
      localStorage.removeItem('atlas-welcome-shown')

      alert('The workspace was cleared. A rescue copy was downloaded first, and the latest copy remains available in this browser.')
      window.location.reload()
    } catch (error) {
      console.error('Reset failed:', error)
      alert('Reset failed. See console for details.')
    }
  }

  const handleShowWelcome = () => {
    localStorage.removeItem('atlas-welcome-shown')
    // Skip the "already has maps" check once, since this was asked for.
    localStorage.setItem('atlas-welcome-force', 'true')
    window.location.reload()
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 520 }}>
        <div className="modal-header">
          <h2 className="modal-title">Settings</h2>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>

        {/* Tabs */}
        <div className="flex border-b" style={{ borderColor: 'var(--border-light)' }}>
          <button
            className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors ${activeTab === 'workspaces' ? 'border-[var(--brand-primary)] text-[var(--brand-primary)]' : 'border-transparent text-[var(--text-secondary)]'}`}
            onClick={() => setActiveTab('workspaces')}
          >◆ Workspaces</button>
          <button
            className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors ${activeTab === 'areas' ? 'border-[var(--brand-primary)] text-[var(--brand-primary)]' : 'border-transparent text-[var(--text-secondary)]'}`}
            onClick={() => setActiveTab('areas')}
          >🌈 Areas</button>
          <button
            className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors ${
              activeTab === 'data' 
                ? 'border-[var(--brand-primary)] text-[var(--brand-primary)]' 
                : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
            onClick={() => setActiveTab('data')}
          >
            📁 Data & Backup
          </button>
          <button
            className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors ${
              activeTab === 'appearance'
                ? 'border-[var(--brand-primary)] text-[var(--brand-primary)]'
                : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
            onClick={() => setActiveTab('appearance')}
          >
            🎨 Appearance
          </button>
          <button
            className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors ${
              activeTab === 'about' 
                ? 'border-[var(--brand-primary)] text-[var(--brand-primary)]' 
                : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
            onClick={() => setActiveTab('about')}
          >
            ℹ️ About
          </button>
        </div>

        <div className="modal-body">
          {activeTab === 'workspaces' && (
            <div className="space-y-4">
              <div>
                <h3 className="font-medium">Workspaces</h3>
                <p className="text-sm" style={{ color: 'var(--text-tertiary)' }}>
                  Separate spaces with their own boards, tasks, notes, docs, categories, and journals. Everything stays in this browser; backups, exports, and sync cover all of them.
                </p>
              </div>
              {workspaces.map(w => {
                const c = counts[w.id]
                return (
                  <div className="workspace-row" key={w.id}>
                    <input className="input" style={{ width: 52, flex: 'none', textAlign: 'center' }} aria-label="Workspace icon" defaultValue={w.icon ?? 'A'} onBlur={e => void updateWorkspace(w.id, { icon: e.target.value.trim() || 'A' })} />
                    <input type="color" aria-label="Workspace color" value={w.color ?? '#6366f1'} onChange={e => void updateWorkspace(w.id, { color: e.target.value })} />
                    <input className="input" aria-label="Workspace name" defaultValue={w.name} onBlur={e => e.target.value.trim() && void updateWorkspace(w.id, { name: e.target.value.trim() })} />
                    {c && <small>{c.boards} maps · {c.tasks} tasks · {c.notes + c.docs} pages</small>}
                    {w.id === workspaceId ? (
                      <span className="text-caption">Current</span>
                    ) : (
                      <button className="btn btn-ghost btn-sm" onClick={() => onSwitchWorkspace(w.id)}>
                        Switch
                      </button>
                    )}
                    <button
                      className="btn btn-ghost btn-sm"
                      disabled={workspaces.length <= 1}
                      onClick={() => {
                        if (!confirm(`Delete “${w.name}” and everything in it? A rescue copy of the whole database is made first.`)) return
                        void (async () => {
                          try {
                            await createSafetyBackup('before-reset')
                            await deleteWorkspace(w.id)
                            if (w.id === workspaceId) onSwitchWorkspace((await listWorkspaces())[0].id)
                          } catch (error) {
                            alert(error instanceof Error ? error.message : 'Could not delete the workspace.')
                          }
                        })()
                      }}
                    >
                      Delete
                    </button>
                  </div>
                )
              })}
              <form
                className="flex items-center gap-2 flex-wrap"
                onSubmit={e => {
                  e.preventDefault()
                  void createWorkspace(newWorkspace.name, { starter: newWorkspace.starter }).then(id => {
                    setNewWorkspace({ name: '', starter: false })
                    onSwitchWorkspace(id)
                  })
                }}
              >
                <input className="input flex-1" aria-label="New workspace name" placeholder="New workspace name" value={newWorkspace.name} onChange={e => setNewWorkspace({ ...newWorkspace, name: e.target.value })} required />
                <label className="text-caption flex items-center gap-1">
                  <input type="checkbox" checked={newWorkspace.starter} onChange={e => setNewWorkspace({ ...newWorkspace, starter: e.target.checked })} /> Include starter examples
                </label>
                <button className="btn btn-primary btn-sm">Create and switch</button>
              </form>
            </div>
          )}
          {activeTab === 'areas' && <div className="space-y-4"><div><h3 className="font-medium">Life Areas</h3><p className="text-sm" style={{color:'var(--text-tertiary)'}}>Use colors to keep family, personal, work, and creative plans clear while seeing everything together.</p></div>{areas.map(a=><div key={a.id} className="flex items-center gap-3"><input type="color" value={a.color} onChange={e=>db.areas.update(a.id,{color:e.target.value})}/><input className="input flex-1" value={a.name} onChange={e=>db.areas.update(a.id,{name:e.target.value})}/><input className="input" style={{width:58}} value={a.icon} onChange={e=>db.areas.update(a.id,{icon:e.target.value})}/><button className="btn btn-ghost btn-sm" onClick={()=>db.areas.update(a.id,{archived:!a.archived})}>{a.archived?'Restore':'Archive'}</button></div>)}<button className="btn btn-secondary" onClick={()=>db.areas.add({id:`area-${crypto.randomUUID()}`,workspaceId,name:'New Area',color:'#14b8a6',icon:'●',sort:Date.now()})}>+ Add area</button></div>}
          {activeTab === 'data' && (
            <div className="space-y-6">
              <div className="safety-card">
                <div className="safety-card-icon">🛟</div>
                <div><h3>Your safe trial</h3><p>Everything here is a separate copy on this device. Atlas never edits or deletes the calendar or task app you already use.</p><div className="safety-points"><span>✓ Existing apps stay untouched</span><span>✓ Rescue copy before restore or reset</span><span>✓ Download a copy whenever you want</span></div></div>
              </div>
              {/* Backup & Restore */}
              <div>
                <h3 className="font-medium mb-2" style={{ color: 'var(--text-primary)' }}>
                  Keep or share a copy
                </h3>
                <p className="text-sm mb-4" style={{ color: 'var(--text-tertiary)' }}>
                  Download a complete copy to keep, or send it to your husband. Restoring a copy replaces only the data in this browser.
                </p>
                
                <div className="flex gap-3">
                  <button
                    onClick={handleExport}
                    disabled={isExporting || isImporting}
                    className="btn btn-primary flex-1"
                  >
                    {isExporting ? 'Preparing copy…' : '⬇️ Download / share copy'}
                  </button>

                  <button
                    onClick={handleImportClick}
                    disabled={isExporting || isImporting}
                    className="btn btn-secondary flex-1"
                  >
                    {isImporting ? 'Restoring…' : '⬆️ Restore a copy'}
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json"
                    className="hidden"
                    onChange={handleFileChange}
                  />
                </div>
                {backupMeta && <div className="backup-status"><span><b>Rescue copy ready</b><small>{new Date(backupMeta.createdAt).toLocaleString()}</small></span><button className="btn btn-ghost btn-sm" disabled={isImporting} onClick={handleRestoreSafetyBackup}>Undo with rescue copy</button></div>}
              </div>

              {/* Plain-text export */}
              <div>
                <h3 className="font-medium mb-2" style={{ color: 'var(--text-primary)' }}>
                  Take your writing anywhere
                </h3>
                <p className="text-sm mb-3" style={{ color: 'var(--text-tertiary)' }}>
                  Documents, notes, journals, ideas, projects, task lists, and mind-map outlines as Markdown, plus tables as CSV. Opens in Obsidian, Notion, or any text editor. Restoring Atlas still uses the JSON copy above.
                </p>
                <button onClick={handleMarkdownExport} disabled={busy !== null} className="btn btn-secondary w-full">
                  {busy === 'markdown' ? 'Bundling files…' : '📝 Export as Markdown & CSV (.zip)'}
                </button>
                {notice && <p className="text-xs mt-2" style={{ color: 'var(--text-secondary)' }}>{notice}</p>}
              </div>

              {/* Folder sync */}
              <div className="rounded-lg p-4" style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border-light)' }}>
                <h3 className="font-medium mb-1" style={{ color: 'var(--text-primary)' }}>Sync between your devices</h3>
                <p className="text-sm mb-3" style={{ color: 'var(--text-tertiary)' }}>
                  Every device keeps its own full copy and works offline. Sync merges them, so edits from both sides are kept.
                </p>
                {sync.enabled ? (
                  <>
                    <div className="backup-status">
                      <span>
                        <b>{sync.busy ? 'Syncing…' : sync.lastError ? 'Sync problem' : sync.lastPullAt ? `Synced ${new Date(Math.max(sync.lastPullAt, sync.lastPushAt ?? 0)).toLocaleTimeString()}` : 'Connected'}</b>
                        <small>
                          {sync.folderLabel}
                          {sync.peers.length ? ` · with ${sync.peers.map(p => p.name).join(', ')}` : sync.mode === 'server' ? ' · no other device online' : ' · no other device yet'}
                        </small>
                        {sync.lastError && <small style={{ color: 'var(--color-error)' }}>{sync.lastError}</small>}
                      </span>
                      <button className="btn btn-secondary btn-sm" disabled={busy !== null} onClick={() => void runSync(syncNow)}>
                        Sync now
                      </button>
                    </div>
                    <div className="flex items-center gap-2 mt-2">
                      <label className="text-caption">This device</label>
                      <input className="input input-sm" style={{ width: 160 }} aria-label="Device name" defaultValue={sync.deviceName} onBlur={e => setDeviceName(e.target.value)} />
                      <button className="btn btn-ghost btn-sm ml-auto" disabled={busy !== null} onClick={() => void runSync(disableSync)}>
                        Stop syncing
                      </button>
                    </div>
                  </>
                ) : sync.needsPermission ? (
                  <div className="backup-status">
                    <span>
                      <b>Folder needs permission again</b>
                      <small>Browsers ask each session. Reconnect “{sync.folderLabel}” to continue syncing.</small>
                    </span>
                    <button className="btn btn-primary btn-sm" disabled={busy !== null} onClick={() => void runSync(resumeBrowserFolder)}>
                      Reconnect
                    </button>
                  </div>
                ) : (
                  <div className="sync-choices">
                    {server && server.state !== 'unavailable' && (
                      <div className="backup-status">
                        <span>
                          <b>Through this Atlas server</b>
                          <small>
                            {server.state === 'signed-out'
                              ? 'Works on iPhone, PC and Mac. Sign in under Shared projects, then come back here.'
                              : server.hasData
                                ? `Signed in as ${server.account.username}. This device will join your other devices; a safety copy is saved first, and where both hold the same item the synced copy is kept.`
                                : `Signed in as ${server.account.username}. This device's planner becomes the starting copy for your other devices.`}
                          </small>
                        </span>
                        <button className="btn btn-primary btn-sm" disabled={busy !== null || server.state !== 'signed-in'} onClick={() => void runSync(enableServerSync)}>
                          {busy === 'sync' ? 'Setting up…' : 'Turn on'}
                        </button>
                      </div>
                    )}
                    {sync.supportsElectron || sync.supportsFolderPicker ? (
                      <div className="backup-status">
                        <span>
                          <b>Through a shared folder</b>
                          <small>No account needed. Pick a folder that iCloud Drive, Dropbox, Syncthing, or a shared drive already keeps in sync.</small>
                        </span>
                        <button className="btn btn-secondary btn-sm" disabled={busy !== null} onClick={() => void runSync(sync.supportsElectron ? enableElectronFolder : enableBrowserFolder)}>
                          {busy === 'sync' ? 'Setting up…' : 'Choose folder…'}
                        </button>
                      </div>
                    ) : (
                      (!server || server.state === 'unavailable') && (
                        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>Open Atlas from your own Atlas server to sync every device through it. Folder sync works in the desktop app and in Chrome or Edge; Safari and Firefox cannot open folders, so use Download / share copy to move data instead.</p>
                      )
                    )}
                  </div>
                )}
                {syncNotice && <p className="text-xs mt-2" style={{ color: 'var(--text-secondary)' }}>{syncNotice}</p>}
              </div>

              {isDesktopApp() && (
                <div className="rounded-lg p-4" style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border-light)' }}>
                  <h3 className="font-medium mb-1" style={{ color: 'var(--text-primary)' }}>Automatic backups</h3>
                  <p className="text-sm mb-2" style={{ color: 'var(--text-tertiary)' }}>
                    The desktop app saves a complete copy to a folder on this Mac twice a day and keeps the newest 14.
                  </p>
                  <div className="backup-status">
                    <span>
                      <b>{desktop?.latest ? `Last backup ${new Date(desktop.latest.createdAt).toLocaleString()}` : 'No backup written yet'}</b>
                      <small>{desktop ? `${desktop.count} kept in ${desktop.folder}` : 'Checking…'}</small>
                    </span>
                    <button className="btn btn-primary btn-sm" disabled={busy !== null} onClick={handleDesktopBackupNow}>
                      {busy === 'desktop' ? 'Saving…' : 'Back up now'}
                    </button>
                  </div>
                  <div className="flex gap-2 mt-2">
                    <button className="btn btn-ghost btn-sm" onClick={() => void revealDesktopBackupFolder()}>Show folder</button>
                    <button className="btn btn-ghost btn-sm" onClick={handleChooseBackupFolder}>Change folder…</button>
                  </div>
                </div>
              )}

              <div className="sharing-note"><span>👥</span><div><b>Testing together</b><p>Sending a copy lets someone try the same setup safely. A copy is separate: later changes stay with whoever made them.</p></div></div>

              {/* Show Welcome Screen */}
              <div>
                <h3 className="font-medium mb-2" style={{ color: 'var(--text-primary)' }}>
                  Welcome Screen
                </h3>
                <p className="text-sm mb-4" style={{ color: 'var(--text-tertiary)' }}>
                  Show the welcome screen with templates again.
                </p>
                <button
                  onClick={handleShowWelcome}
                  className="btn btn-secondary"
                >
                  🎉 Show Welcome Screen
                </button>
              </div>

              {/* Danger Zone */}
              <div 
                className="rounded-lg p-4"
                style={{ background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.2)' }}
              >
                <h3 className="font-medium mb-2 text-red-600">
                  Start over
                </h3>
                <p className="text-sm mb-4" style={{ color: 'var(--text-secondary)' }}>
                  Clear this browser and start fresh. Atlas downloads a rescue copy first.
                </p>
                <ul className="text-sm mb-4 list-disc list-inside" style={{ color: 'var(--text-tertiary)' }}>
                  <li>Your other calendar and task apps are not affected</li>
                  <li>You can restore the downloaded copy later</li>
                </ul>
                <button
                  onClick={handleResetData}
                  className="btn btn-danger"
                >
                  🗑️ Clear this workspace
                </button>
              </div>

              {/* Storage Info */}
              <div 
                className="rounded-lg p-4"
                style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border-light)' }}
              >
                <div className="flex items-start gap-3">
                  <span className="text-2xl">💾</span>
                  <div>
                    <h4 className="font-medium mb-1" style={{ color: 'var(--text-primary)' }}>
                      100% Local Storage
                    </h4>
                    <p className="text-sm" style={{ color: 'var(--text-tertiary)' }}>
                      {sync.mode === 'server' ? 'Your data is saved in this browser and synced with your own Atlas server.' : 'Your data is saved in this browser. Nothing is sent to a server.'} Atlas does not connect to or change your existing calendar.
                    </p>
                    {storage && (
                      <div className="backup-status">
                        <span>
                          <b>
                            {storage.persisted === true
                              ? '✓ Protected from automatic browser cleanup'
                              : storage.persisted === false
                                ? 'Not yet protected from browser cleanup'
                                : 'Protection status unavailable in this browser'}
                          </b>
                          <small>
                            {storage.usage !== undefined ? `Using ${formatBytes(storage.usage)}${storage.quota ? ` of ${formatBytes(storage.quota)}` : ''}. ` : ''}
                            {storage.persisted === false ? 'Installing Atlas as an app, or using it a few more times, helps the browser grant protection.' : ''}
                          </small>
                        </span>
                        {storage.persisted === false && (
                          <button className="btn btn-secondary btn-sm" disabled={busy !== null} onClick={handleProtectStorage}>
                            {busy === 'protect' ? 'Asking…' : 'Protect'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'appearance' && (
            <div className="space-y-6">
              <div>
                <h3 className="font-medium mb-2" style={{ color: 'var(--text-primary)' }}>
                  Theme
                </h3>
                <p className="text-sm mb-4" style={{ color: 'var(--text-tertiary)' }}>
                  Choose how Atlas looks on your device.
                </p>
                <div className="theme-toggle-group">
                  {(
                    [
                      { id: 'light' as const, label: 'Light', icon: '☀️' },
                      { id: 'dark' as const, label: 'Dark', icon: '🌙' },
                      { id: 'system' as const, label: 'System', icon: '💻' },
                    ] as const
                  ).map(opt => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`theme-toggle-btn ${theme === opt.id ? 'active' : ''}`}
                      onClick={() => {
                        setTheme(opt.id)
                        applyTheme(opt.id)
                      }}
                    >
                      <span>{opt.icon}</span>
                      <span>{opt.label}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <h3 className="font-medium mb-2" style={{ color: 'var(--text-primary)' }}>
                  Accent
                </h3>
                <p className="text-sm mb-4" style={{ color: 'var(--text-tertiary)' }}>
                  The one colour used for buttons, links and selection. Everything else stays grey.
                </p>
                <div className="accent-swatches" role="radiogroup" aria-label="Accent colour">
                  {ACCENT_PRESETS.map(preset => (
                    <button
                      key={preset.id}
                      type="button"
                      role="radio"
                      aria-checked={accent === preset.id}
                      className={`accent-swatch ${accent === preset.id ? 'active' : ''}`}
                      onClick={() => chooseAccent(preset.id)}
                    >
                      <i style={{ background: preset.swatch[isDarkActive() ? 1 : 0] }} />
                      {preset.label}
                    </button>
                  ))}
                  <label className={`accent-swatch ${accent.startsWith('#') ? 'active' : ''}`}>
                    <input
                      type="color"
                      aria-label="Custom accent colour"
                      value={accent.startsWith('#') ? accent : '#2563eb'}
                      onChange={e => chooseAccent(e.target.value as AccentPreference)}
                    />
                    Custom
                  </label>
                </div>
              </div>
              <div><h3 className="font-medium mb-2">Local reminders</h3><p className="text-sm mb-4" style={{color:'var(--text-tertiary)'}}>Atlas only asks for notification access when you choose. Reminders stay on this device.</p><button className="btn btn-secondary" disabled={!('Notification' in window)||Notification.permission==='granted'} onClick={async()=>{if('Notification' in window){const permission=await Notification.requestPermission();if(permission==='granted') window.location.reload()}}}>{'Notification' in window&&Notification.permission==='granted'?'✓ Reminders enabled':'Enable reminders'}</button></div>
              {player&&<div><h3 className="font-medium mb-2">Gentle rewards</h3><p className="text-sm mb-3" style={{color:'var(--text-tertiary)'}}>Progress is encouraging, private, and never removes XP for missed days.</p><div className="reward-settings">{([['rewardsEnabled','XP and achievements'],['showXp','Show level progress'],['animationsEnabled','Celebrations'],['soundsEnabled','Reward sounds'],['streaksEnabled','Positive streaks']] as const).map(([key,label])=><label key={key}><input type="checkbox" checked={player[key]} onChange={e=>db.playerProfiles.update(player.id,{[key]:e.target.checked,updatedAt:Date.now()})}/><span>{label}</span></label>)}</div></div>}
            </div>
          )}

          {activeTab === 'about' && (
            <div className="space-y-6">
              {/* About */}
              <div className="text-center py-4">
                <img src={`${import.meta.env.BASE_URL}atlas-home-icon.svg`} alt="" className="w-16 h-16 mx-auto rounded-2xl mb-4" />
                <h2 className="text-xl font-bold mb-2" style={{ color: 'var(--text-primary)' }}>
                  Atlas
                </h2>
                <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                  A little space for everything: mind maps, tasks, notes, docs, and plans that stay on your device.
                </p>
                <p className="text-xs mt-2" style={{ color: 'var(--text-tertiary)' }}>
                  Version {__APP_VERSION__}
                </p>
              </div>

              {/* Features */}
              <div>
                <h3 className="font-medium mb-3" style={{ color: 'var(--text-primary)' }}>
                  Features
                </h3>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  {[
                    { icon: '🧠', text: 'Mind Maps' },
                    { icon: '✅', text: 'Tasks & Boards' },
                    { icon: '📊', text: 'Tables' },
                    { icon: '📅', text: 'Calendar' },
                    { icon: '📝', text: 'Notes' },
                    { icon: '🔗', text: 'Graph View' },
                    { icon: '🎨', text: 'Templates' },
                    { icon: '💾', text: '100% Local' },
                  ].map(f => (
                    <div key={f.text} className="flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
                      <span>{f.icon}</span>
                      <span>{f.text}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* License */}
              <div 
                className="rounded-lg p-4"
                style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border-light)' }}
              >
                <h4 className="font-medium mb-2" style={{ color: 'var(--text-primary)' }}>
                  MIT License
                </h4>
                <p className="text-sm" style={{ color: 'var(--text-tertiary)' }}>
                  This software is open source and free to use, modify, and distribute.
                </p>
              </div>

              {/* Keyboard Shortcuts */}
              <div>
                <h3 className="font-medium mb-3" style={{ color: 'var(--text-primary)' }}>
                  Keyboard Shortcuts
                </h3>
                <div className="space-y-2 text-sm">
                  {[
                    { keys: '⌘K', action: 'Command Menu' },
                    { keys: '⌘B', action: 'Toggle Sidebar' },
                    { keys: 'Tab', action: 'Add Child Node' },
                    { keys: 'Enter', action: 'Add Sibling Node' },
                    { keys: 'Delete', action: 'Delete Selection' },
                    { keys: '⌘Z', action: 'Undo' },
                    { keys: '⇧⌘Z', action: 'Redo' },
                  ].map(s => (
                    <div key={s.keys} className="flex items-center justify-between">
                      <span style={{ color: 'var(--text-secondary)' }}>{s.action}</span>
                      <kbd 
                        className="px-2 py-1 rounded text-xs font-mono"
                        style={{ background: 'var(--bg-tertiary)', color: 'var(--text-primary)' }}
                      >
                        {s.keys}
                      </kbd>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
