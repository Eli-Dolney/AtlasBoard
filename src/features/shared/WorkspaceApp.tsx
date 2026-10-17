import { lazy, Suspense, useCallback, useEffect, useState, useRef } from 'react'
import { api, clearSharedCaches, type Project, type User } from './api'
const SharedProject = lazy(() => import('./SharedProject'))
import './shared.css'
const PersonalApp = lazy(() => import('../../App'))
export default function WorkspaceApp() {
  const signingOut = useRef(false)
  const [shared, setShared] = useState(
      () => location.hash.startsWith('#join=') || location.hash === '#shared'
    ),
    [user, setUser] = useState<User | null>(null),
    [projects, setProjects] = useState<Project[]>([]),
    [selected, setSelected] = useState('')
  const [setup, setSetup] = useState(false),
    [available, setAvailable] = useState(false),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const [invite, setInvite] = useState(() =>
    location.hash.startsWith('#join=') ? location.hash.slice(6) : ''
  )
  const [username, setUsername] = useState(''),
    [password, setPassword] = useState(''),
    [setupToken, setSetupToken] = useState(''),
    [newProject, setNewProject] = useState('')
  const refresh = useCallback(async () => {
    try {
      const s = await api<{ needed: boolean; sharedDefault?: boolean }>('/setup')
      setSetup(s.needed)
      if (s.sharedDefault && !location.hash) setShared(true)
      setAvailable(true)
    } catch {
      setAvailable(false)
      return
    }
    try {
      const current = await api<User>('/me')
      setUser(current)
      setProjects(await api<Project[]>('/projects'))
    } catch {
      setUser(null)
      setProjects([])
      setSelected('')
    }
  }, [])
  useEffect(() => {
    void refresh()
  }, [refresh])
  useEffect(() => {
    const sync = () => {
      if (location.hash.startsWith('#join=')) {
        setInvite(location.hash.slice(6))
        setShared(true)
      }
    }
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])
  const accessLost = useCallback(() => {
    if (signingOut.current) return
    setSelected('')
    setError('Project access ended or your session expired.')
    void refresh()
  }, [refresh])
  const act = async (fn: () => Promise<void>) => {
    setError('')
    setBusy(true)
    try {
      await fn()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const project = projects.find(p => p.id === selected)
  return (
    <div className="workspace-shell">
      <div className="workspace-switcher">
        <strong>Atlas</strong>
        <button
          aria-pressed={!shared}
          onClick={() => {
            setShared(false)
            location.hash = '#/dashboard'
          }}
        >
          Personal
        </button>
        <button
          aria-pressed={shared}
          onClick={() => {
            setShared(true)
            location.hash = '#shared'
            void refresh()
          }}
        >
          Shared projects
        </button>
        {shared && user && (
          <>
            <select
              aria-label="Shared project"
              value={selected}
              onChange={e => setSelected(e.target.value)}
            >
              <option value="">Choose a project</option>
              {projects.map(p => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <span>{user.username}</span>
            <button
              disabled={busy}
              onClick={() =>
                void act(async () => {
                  if (
                    !confirm(
                      'Sign out and clear shared copies from this browser? Wait for “Saved to server” first; any unsynced board edits will be discarded. Close other Atlas tabs before continuing.'
                    )
                  )
                    return
                  signingOut.current = true
                  try {
                    await api('/logout', {})
                  } catch (error) {
                    signingOut.current = false
                    throw error
                  }
                  setError('')
                  setSelected('')
                  setUser(null)
                  setProjects([])
                  setPassword('')
                  await new Promise(r => setTimeout(r, 0))
                  try {
                    await clearSharedCaches()
                  } finally {
                    signingOut.current = false
                  }
                })
              }
            >
              Sign out
            </button>
          </>
        )}
      </div>
      {!shared ? (
        <Suspense fallback={<p>Loading personal planner…</p>}>
          <PersonalApp />
        </Suspense>
      ) : (
        <main className="shared-app">
          {error && (
            <p className="shared-error" role="alert">
              {error}
            </p>
          )}
          {!available ? (
            <section className="shared-welcome">
              <h1>Shared projects</h1>
              <p>
                Start the Atlas server on your MacBook, then open its local address. Your personal
                planner is available without the server.
              </p>
              <button onClick={() => void refresh()}>Try connection again</button>
            </section>
          ) : !user ? (
            <section className="shared-welcome">
              <h1>
                {setup ? 'Set up your Atlas server' : invite ? 'Join a shared project' : 'Sign in'}
              </h1>
              <p>
                {setup
                  ? 'Use the setup key shown by the Mac launch script. This creates the first account.'
                  : invite
                    ? 'Create an account with this invitation, or sign in if you already have one.'
                    : 'Accounts are created through project invitations.'}
              </p>
              <form
                onSubmit={e => {
                  e.preventDefault()
                  void act(async () => {
                    await api(setup ? '/setup' : invite ? '/join' : '/login', {
                      username,
                      password,
                      ...(setup ? { setupToken } : {}),
                      ...(invite ? { token: invite } : {}),
                    })
                    setPassword('')
                    setSetupToken('')
                    setInvite('')
                    location.hash = '#shared'
                    await refresh()
                  })
                }}
              >
                {setup && (
                  <label>
                    Setup key
                    <input
                      required
                      type="password"
                      value={setupToken}
                      onChange={e => setSetupToken(e.target.value)}
                    />
                  </label>
                )}
                <label>
                  Username
                  <input
                    required
                    autoComplete="username"
                    pattern="[a-zA-Z0-9_-]{3,32}"
                    minLength={3}
                    maxLength={32}
                    value={username}
                    onChange={e => setUsername(e.target.value)}
                  />
                </label>
                <label>
                  Password
                  <input
                    required
                    type="password"
                    aria-label="Password"
                    autoComplete={setup || invite ? 'new-password' : 'current-password'}
                    minLength={12}
                    maxLength={128}
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                  />
                  <small>At least 12 characters.</small>
                </label>
                <button disabled={busy}>
                  {setup ? 'Create owner account' : invite ? 'Create account and join' : 'Sign in'}
                </button>
                {invite && !setup && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void act(async () => {
                        await api('/login', { username, password })
                        setPassword('')
                        await refresh()
                      })
                    }
                  >
                    Sign in with existing account
                  </button>
                )}
              </form>
            </section>
          ) : invite ? (
            <section className="shared-welcome">
              <h1>Accept invitation</h1>
              <p>Join this project as {user.username}.</p>
              <button
                disabled={busy}
                onClick={() =>
                  void act(async () => {
                    const r = await api<{ project: string }>('/join', { token: invite })
                    setInvite('')
                    location.hash = '#shared'
                    await refresh()
                    setSelected(r.project)
                  })
                }
              >
                Join project
              </button>
              <button
                onClick={() => {
                  setInvite('')
                  location.hash = '#shared'
                }}
              >
                Cancel
              </button>
            </section>
          ) : project ? (
            <Suspense fallback={<p>Loading shared project…</p>}>
              <SharedProject
                key={`${user.id}-${project.id}`}
                project={project}
                user={user}
                onAccessLost={accessLost}
              />
            </Suspense>
          ) : (
            <section className="shared-welcome">
              <h1>Your shared projects</h1>
              <p>
                Invite friends into a project to share boards, tasks, and its calendar. Personal
                stays on this device.
              </p>
              <div className="shared-cards">
                {projects.map(p => (
                  <button key={p.id} onClick={() => setSelected(p.id)}>
                    {p.name}
                  </button>
                ))}
              </div>
              <form
                onSubmit={e => {
                  e.preventDefault()
                  void act(async () => {
                    const p = await api<Project>('/projects', { name: newProject })
                    setNewProject('')
                    await refresh()
                    setSelected(p.id)
                  })
                }}
              >
                <label>
                  New project name
                  <input
                    required
                    maxLength={100}
                    value={newProject}
                    onChange={e => setNewProject(e.target.value)}
                  />
                </label>
                <button disabled={busy}>Create project</button>
              </form>
            </section>
          )}
        </main>
      )}
    </div>
  )
}
