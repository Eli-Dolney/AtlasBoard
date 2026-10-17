import { useEffect, useState } from 'react'
import { localDate } from '../../lib/planner'

export function useAction() {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to save. Please try again.')
    } finally {
      setBusy(false)
    }
  }
  return {
    run,
    busy,
    error,
    feedback: error ? (
      <p className="planner-error" role="alert">
        {error}
      </p>
    ) : null,
  }
}
export function useToday() {
  const [today, setToday] = useState(localDate())
  useEffect(() => {
    const update = () => setToday(localDate())
    const timer = window.setInterval(update, 30_000)
    window.addEventListener('focus', update)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', update)
    }
  }, [])
  return today
}
