/**
 * IdentityDelta.jsx — identity drift against the most recent saved session.
 *
 * Uses the existing backend endpoints:
 *   GET  /api/sessions  → most recent session id
 *   POST /api/delta     → { emotion, conflict, temporal } changes
 *
 * This is the UI surface for `/api/delta`, which previously existed but was
 * only reachable from the legacy endpoint tester.
 */
import { useEffect, useState } from 'react'
import { Icon, Badge } from './ui'
import styles from './IdentityDelta.module.css'

const BACKEND = import.meta.env.VITE_BACKEND_URL || 'http://localhost:3001'

const LABELS = {
  emotion:  'Emotion',
  conflict: 'Conflict',
  temporal: 'Temporal',
}

const ICONS = {
  emotion:  'heart',
  conflict: 'bolt',
  temporal: 'timer',
}

export default function IdentityDelta({ currentParsed }) {
  const [state, setState] = useState({ loading: true, hasPrevious: false, deltas: {}, error: '' })

  useEffect(() => {
    let cancelled = false
    async function load() {
      if (!currentParsed) {
        setState({ loading: false, hasPrevious: false, deltas: {}, error: '' })
        return
      }
      try {
        const sessionsRes = await fetch(`${BACKEND}/api/sessions`)
        const sessionsData = await sessionsRes.json()
        const latest = (sessionsData.sessions || [])[0]
        if (!latest?.id) {
          if (!cancelled) setState({ loading: false, hasPrevious: false, deltas: {}, error: '' })
          return
        }
        const deltaRes = await fetch(`${BACKEND}/api/delta`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ currentParsed, sessionId: latest.id }),
        })
        const deltaData = await deltaRes.json()
        if (cancelled) return
        setState({
          loading: false,
          hasPrevious: Boolean(deltaData.hasPrevious),
          deltas: deltaData.deltas || {},
          error: deltaData.error || '',
        })
      } catch (err) {
        if (!cancelled) setState({ loading: false, hasPrevious: false, deltas: {}, error: err.message })
      }
    }
    load()
    return () => { cancelled = true }
  }, [currentParsed])

  const entries = Object.entries(state.deltas || {})
  const hasDrift = entries.length > 0

  return (
    <section className={styles.panel} aria-label="Identity drift">
      <div className={styles.header}>
        <span className={styles.title}>
          <Icon name="delta" size={14} />
          IDENTITY DRIFT
        </span>
        <Badge tone={hasDrift ? 'magenta' : 'default'} icon={hasDrift ? 'bolt' : 'check'}>
          {state.loading ? 'checking' : hasDrift ? `${entries.length} shift${entries.length === 1 ? '' : 's'}` : 'stable'}
        </Badge>
      </div>

      {state.error && <p className={styles.note}>Could not read prior sessions: {state.error}</p>}
      {!state.error && state.loading && <p className={styles.note}>Comparing with your last saved session…</p>}
      {!state.error && !state.loading && !state.hasPrevious && (
        <p className={styles.note}>First saved session — no prior identity snapshot to compare yet.</p>
      )}
      {!state.error && !state.loading && state.hasPrevious && !hasDrift && (
        <p className={styles.note}>No material drift detected since your last saved session.</p>
      )}
      {!state.error && !state.loading && hasDrift && (
        <div className={styles.deltas}>
          {entries.map(([key, value]) => (
            <div key={key} className={styles.delta}>
              <span className={styles.deltaLabel}>
                <Icon name={ICONS[key] || 'delta'} size={12} />
                {LABELS[key] || key}
              </span>
              <span className={styles.deltaValues}>
                <span className={styles.from}>{String(value.from ?? '—')}</span>
                <Icon name="arrowRight" size={12} />
                <span className={styles.to}>{String(value.to ?? '—')}</span>
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
