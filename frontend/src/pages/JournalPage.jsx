/**
 * JournalPage.jsx — SCI Identity Journal
 *
 * Tier 1: Rapid Capture — confrontational prompts + timed free-write + emotion tags
 * Tier 2: Synthesis — AI reads last 7 entries → returns Cockpit pre-fill
 *
 * Props:
 *   onContinue(preFill)  — passes synthesis result to App → Cockpit
 *   onSkip()             — skip directly to Cockpit with no pre-fill
 */
import { useState, useEffect, useRef } from 'react'
import styles from './JournalPage.module.css'
import SuggestiveEditor from '../components/SuggestiveEditor'
import { Icon } from '../components/ui'
import { LANGUAGES, getPrompts, getEmotions, getUI, EMOTION_ICONS } from '../i18n/questions'

const STORAGE_KEY = 'sci_journal_entries'
const LANG_KEY = 'sci_language'
const DRAFT_KEY = 'sci_journal_draft'
const API_BASE = import.meta.env.VITE_BACKEND_URL || 'http://localhost:3001'

const DURATIONS = [5, 10, 15]
const AUTOSAVE_MS = 30000

function loadEntries() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]') } catch { return [] }
}
function saveEntries(entries) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(entries.slice(-30))) } catch {}
}
function loadDraft() {
  try { return JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null') } catch { return null }
}
function clearDraft() {
  try { localStorage.removeItem(DRAFT_KEY) } catch {}
}
function persistDraft(draft) {
  try { localStorage.setItem(DRAFT_KEY, JSON.stringify(draft)) } catch {}
}

function formatDate(ts) {
  return new Date(ts).toLocaleDateString('en-KE', { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export default function JournalPage({ onContinue, onSkip }) {
  const draft = loadDraft()
  const [lang,         setLang]         = useState(() => localStorage.getItem(LANG_KEY) || 'en')
  const [entries,      setEntries]      = useState(() => loadEntries())
  const [text,         setText]         = useState(() => draft?.text || '')
  const [emotions,     setEmotions]     = useState(() => draft?.emotions || [])
  const [promptIdx,    setPromptIdx]    = useState(() => draft?.promptIdx ?? Math.floor(Math.random() * getPrompts(lang).length))
  const [duration,     setDuration]     = useState(10)
  const [timerSecs,    setTimerSecs]    = useState(null)   // null = not started
  const [timerRunning, setTimerRunning] = useState(false)
  const [view,         setView]         = useState('write') // 'write' | 'history'
  const [synthesizing, setSynthesizing] = useState(false)
  const [synthResult,  setSynthResult]  = useState(null)
  const [saved,        setSaved]        = useState(false)
  const [breadcrumbs,  setBreadcrumbs]  = useState(() => draft?.breadcrumbs || [])
  const [selection,    setSelection]    = useState(null)   // { text, x, y }
  const [hookToast,    setHookToast]    = useState('')
  const [draftNote,    setDraftNote]    = useState(() => draft ? 'Draft restored' : '')
  const intervalRef = useRef(null)
  const textareaRef = useRef(null)
  const editorWrapRef = useRef(null)
  const [focusMode, setFocusMode] = useState(false)

  // Keep the newest text available to interval callbacks without re-arming them.
  const textRef = useRef(text)
  useEffect(() => { textRef.current = text }, [text])
  const emotionsRef = useRef(emotions)
  useEffect(() => { emotionsRef.current = emotions }, [emotions])

  // ── Breadcrumbs + 30 s non-disruptive auto-save ───────────────────────────
  const breadcrumbsRef = useRef(breadcrumbs)
  useEffect(() => { breadcrumbsRef.current = breadcrumbs }, [breadcrumbs])

  function pushBreadcrumb(force = false) {
    const words = textRef.current.trim() ? textRef.current.trim().split(/\s+/).length : 0
    if (!force && words === 0) return
    setBreadcrumbs(prev => {
      const last = prev[prev.length - 1]
      if (!force && last && last.words === words && last.emotions.length === emotionsRef.current.length) return prev
      return [...prev, {
        at: Date.now(),
        words,
        emotions: [...emotionsRef.current],
        offset: textRef.current.length,
      }].slice(-60)
    })
  }

  useEffect(() => {
    if (view !== 'write') return undefined
    const id = setInterval(() => {
      const body = textRef.current.trim()
      if (!body) return
      persistDraft({
        text: textRef.current,
        emotions: emotionsRef.current,
        promptIdx,
        breadcrumbs: breadcrumbsRef.current,
        savedAt: Date.now(),
      })
      pushBreadcrumb()
      setDraftNote(`Draft auto-saved ${new Date().toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' })}`)
    }, AUTOSAVE_MS)
    return () => clearInterval(id)
  }, [view, promptIdx])

  // ── Timer ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!timerRunning) { clearInterval(intervalRef.current); return }
    intervalRef.current = setInterval(() => {
      setTimerSecs(s => {
        if (s <= 1) { clearInterval(intervalRef.current); setTimerRunning(false); return 0 }
        return s - 1
      })
    }, 1000)
    return () => clearInterval(intervalRef.current)
  }, [timerRunning])

  function startTimer() {
    setTimerSecs(duration * 60)
    setTimerRunning(true)
    setSaved(false)
    textareaRef.current?.focus()
  }

  function toggleEmotion(key) {
    setEmotions(prev => prev.includes(key) ? prev.filter(e => e !== key) : [...prev, key])
  }

  function saveEntry() {
    if (!text.trim()) return
    const entry = {
      text: text.trim(),
      emotions,
      timestamp: Date.now(),
      promptIdx,
      metadata: { breadcrumbs: breadcrumbs.length ? breadcrumbs : [{ at: Date.now(), words: text.trim().split(/\s+/).length, emotions }] },
    }
    const updated = [...entries, entry]
    setEntries(updated)
    saveEntries(updated)
    clearDraft()
    setBreadcrumbs([])
    setSaved(true)
    setDraftNote('')
    setTimeout(() => setSaved(false), 2000)

    // Non-blocking backend persistence. A failed sync never blocks capture.
    fetch(`${API_BASE}/api/journal/entries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry),
    }).catch(() => {})
  }

  // ── Selection → Hook Book ──────────────────────────────────────────────────
  function handleEditorMouseUp() {
    // Let the browser settle the selection first.
    setTimeout(() => {
      const sel = window.getSelection()
      if (!sel || sel.isCollapsed || !sel.rangeCount) { setSelection(null); return }
      const range = sel.getRangeAt(0)
      if (!editorWrapRef.current?.contains(range.commonAncestorContainer)) return
      const picked = sel.toString().trim()
      if (picked.length < 4) { setSelection(null); return }
      const rect = range.getBoundingClientRect()
      setSelection({
        text: picked.slice(0, 500),
        x: Math.min(Math.max(rect.left, 12), window.innerWidth - 190),
        y: Math.max(rect.top - 44, 8),
      })
    }, 0)
  }

  async function extractSelection() {
    if (!selection?.text) return
    const picked = selection.text
    setSelection(null)
    try {
      const res = await fetch(`${API_BASE}/api/hookbook/hooks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: picked, origin: 'journal', status: 'spark' }),
      })
      const data = await res.json()
      setHookToast(data.deduplicated ? 'Already in your Hook Book' : 'Saved to Hook Book')
    } catch {
      setHookToast('Could not reach the Hook Book (offline)')
    }
    setTimeout(() => setHookToast(''), 2600)
  }

  async function saveHookLine(line) {
    try {
      const res = await fetch(`${API_BASE}/api/hookbook/hooks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: line, origin: 'journal', status: 'spark' }),
      })
      const data = await res.json()
      setHookToast(data.deduplicated ? 'Already in your Hook Book' : 'Saved to Hook Book')
    } catch {
      setHookToast('Could not reach the Hook Book (offline)')
    }
    setTimeout(() => setHookToast(''), 2600)
  }

  function jumpToBreadcrumb(b) {
    const ta = editorWrapRef.current?.querySelector('textarea')
    if (!ta) return
    ta.focus()
    const offset = Math.min(b.offset ?? 0, ta.value.length)
    ta.setSelectionRange(offset, offset)
  }

  async function synthesize() {
    const toSend = entries.length ? entries : [{ text: text.trim(), emotions, timestamp: Date.now(), promptIdx }]
    if (!toSend.some(e => e.text?.trim())) return

    setSynthesizing(true)
    setSynthResult(null)
    try {
      const apiKey  = localStorage.getItem('sci_api_key') || ''
      const provider = localStorage.getItem('sci_provider') || 'claude'
      const res = await fetch(`${API_BASE}/api/journal/synthesize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entries: toSend, apiKey, provider }),
      })
      const data = await res.json()
      setSynthResult(data)
    } catch (e) {
      setSynthResult({ error: 'Synthesis failed — backend running?' })
    }
    setSynthesizing(false)
  }

  function nextPrompt() {
    setPromptIdx(i => (i + 1) % PROMPTS.length)
    setText('')
    setEmotions([])
    setBreadcrumbs([])
    clearDraft()
    setTimerSecs(null)
    setTimerRunning(false)
    setSaved(false)
    setSynthResult(null)
    setDraftNote('')
  }

  function changeLang(next) {
    setLang(next)
    try { localStorage.setItem(LANG_KEY, next) } catch {}
    setPromptIdx(0)
  }

  const PROMPTS     = getPrompts(lang)
  const EMOTION_TAGS = Object.entries(getEmotions(lang)).map(([key, label]) => ({ key, label }))
  const ui          = getUI(lang)
  const prompt      = PROMPTS[promptIdx]
  const mins = timerSecs !== null ? Math.floor(timerSecs / 60) : duration
  const secs = timerSecs !== null ? timerSecs % 60 : 0
  const timerDone = timerSecs === 0

  return (
    <div className={styles.page}>
      <div className={styles.layout}>

        {/* ── Left rail: nav + history ─────────────────────────────────── */}
        <div className={styles.rail}>
          <div className={styles.railHeader}>
            <span className={styles.railTitle}>{ui.journal}</span>
            <span className={styles.railSub}>{entries.length} {ui.entries}</span>
          </div>

          <div className={styles.langRow} role="group" aria-label="Journal language">
            {LANGUAGES.map(l => (
              <button
                key={l.id}
                className={[styles.langBtn, lang === l.id ? styles.langActive : ''].join(' ')}
                onClick={() => changeLang(l.id)}
                aria-pressed={lang === l.id}
                title={l.label}
              >{l.short}</button>
            ))}
          </div>

          <div className={styles.railTabs}>
            <button className={[styles.railTab, view === 'write'   ? styles.railTabActive : ''].join(' ')} onClick={() => setView('write')}>{ui.write}</button>
            <button className={[styles.railTab, view === 'history' ? styles.railTabActive : ''].join(' ')} onClick={() => setView('history')}>{ui.history}</button>
          </div>

          {view === 'history' && (
            <div className={styles.historyList}>
              {entries.length === 0 && <p className={styles.emptyNote}>No entries yet.</p>}
              {[...entries].reverse().slice(0, 10).map((e, i) => (
                <div key={i} className={styles.historyCard}>
                  <p className={styles.historyDate}>{formatDate(e.timestamp)}</p>
                  <p className={styles.historyPrompt}>{PROMPTS[e.promptIdx]?.q}</p>
                  <p className={styles.historyText}>{e.text.slice(0, 120)}{e.text.length > 120 ? '…' : ''}</p>
                  {e.emotions?.length > 0 && (
                    <div className={styles.historyEmotions}>
                      {e.emotions.map(em => <span key={em} className={styles.historyEmoTag}>{EMOTION_TAGS.find(t => t.key === em)?.label || em}</span>)}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Skip / continue actions */}
          <div className={styles.railActions}>
            <button className={styles.skipBtn} onClick={onSkip}>{ui.skip}</button>
          </div>
        </div>

        {/* ── Main write area ──────────────────────────────────────────── */}
        {view === 'write' && (
          <div className={styles.main}>

            {/* Prompt */}
            <div className={styles.promptCard}>
              <span className={styles.promptNum}>{promptIdx + 1} / {PROMPTS.length}</span>
              <h2 className={styles.promptQ}>{prompt.q}</h2>
              <p className={styles.promptSub}>{prompt.sub}</p>
              <button className={styles.nextPromptBtn} onClick={nextPrompt}>
                <Icon name="refresh" size={12} /> {ui.different}
              </button>
            </div>

            {/* Timer controls */}
            <div className={styles.timerRow}>
              <div className={styles.durationPills}>
                {DURATIONS.map(d => (
                  <button
                    key={d}
                    className={[styles.durPill, duration === d ? styles.durActive : ''].join(' ')}
                    onClick={() => { setDuration(d); setTimerSecs(null); setTimerRunning(false) }}
                    disabled={timerRunning}
                  >{d} min</button>
                ))}
              </div>

              {timerSecs === null ? (
                <button className={styles.startBtn} onClick={startTimer}>
                  <Icon name="play" size={12} /> {ui.start}
                </button>
              ) : (
                <div className={[styles.timerDisplay, timerDone ? styles.timerDone : timerSecs < 60 ? styles.timerLow : ''].join(' ')}>
                  {String(mins).padStart(2,'0')}:{String(secs).padStart(2,'0')}
                  {timerDone && <span className={styles.timerDoneLabel}> ✓ TIME</span>}
                </div>
              )}
            </div>

            {/* Emotion tags */}
            <div className={styles.emotionRow}>
              <span className={styles.emotionLabel}>{ui.tagWhileWriting}</span>
              {EMOTION_TAGS.map(t => (
                <button
                  key={t.key}
                  className={[styles.emoTag, emotions.includes(t.key) ? styles.emoTagActive : ''].join(' ')}
                  onClick={() => toggleEmotion(t.key)}
                >
                  <Icon name={EMOTION_ICONS[t.key] || 'sparkles'} size={12} /> {t.label}
                </button>
              ))}
            </div>

            {/* Write area — NLP-powered suggestive editor.
                Selection is read after mouse-up only; nothing intercepts keys. */}
            <div className={styles.editorWrap} ref={editorWrapRef} onMouseUp={handleEditorMouseUp}>
              <SuggestiveEditor
                value={text}
                onChange={setText}
                placeholder="Start writing. Don't edit. Don't judge. Just let it out..."
                label="JOURNAL ENTRY"
                rows={10}
                showSpectrum={true}
                showMirror={true}
                showNextLines={true}
                focusable={true}
              />
            </div>

            {selection && (
              <button
                className={styles.extractBtn}
                style={{ left: selection.x, top: selection.y }}
                onMouseDown={(e) => e.preventDefault()}
                onClick={extractSelection}
              >
                + Extract to Hook Book
              </button>
            )}
            {hookToast && <div className={styles.hookToast}>{hookToast}</div>}

            {/* Emotion breadcrumbs — click to jump to that point in the draft. */}
            {breadcrumbs.length > 0 && (
              <div className={styles.breadcrumbStrip} aria-label="Emotion timeline">
                <span className={styles.breadcrumbLabel}>FLOW</span>
                {breadcrumbs.map((b, i) => {
                  const intensity = Math.min(1, (b.emotions.length / 3) * 0.7 + b.words / 400)
                  return (
                    <button
                      key={i}
                      className={styles.breadcrumb}
                      style={{ height: `${8 + intensity * 20}px` }}
                      title={`${new Date(b.at).toLocaleTimeString()} · ${b.words} words${b.emotions.length ? ' · ' + b.emotions.join(', ') : ''}`}
                      onClick={() => jumpToBreadcrumb(b)}
                      aria-label={`Jump to ${b.words} words at ${new Date(b.at).toLocaleTimeString()}`}
                    />
                  )
                })}
              </div>
            )}

            <div className={styles.writeFooter}>
              <span className={styles.wordCount}>
                {text.trim() ? text.trim().split(/\s+/).length : 0} {ui.words}
                {draftNote && <span className={styles.draftNote}> · {draftNote}</span>}
              </span>

              <div className={styles.writeActions}>
                <button
                  className={[styles.saveBtn, saved ? styles.saveDone : ''].join(' ')}
                  onClick={saveEntry}
                  disabled={!text.trim()}
                >
                  <Icon name={saved ? 'check' : 'save'} size={13} />
                  {saved ? ui.saved : ui.save}
                </button>

                <button
                  className={styles.synthBtn}
                  onClick={synthesize}
                  disabled={synthesizing || (!text.trim() && entries.length === 0)}
                >
                  <Icon name="sparkles" size={13} />
                  {synthesizing ? '…' : `${ui.synthesize}${entries.length > 0 ? ` (${Math.min(entries.length, 7)})` : ''}`}
                </button>
              </div>
            </div>

            {/* Synthesis result */}
            {synthResult && !synthResult.error && (
              <div className={styles.synthCard}>
                <div className={styles.synthHeader}>
                  <span className={styles.synthTitle}>◈ IDENTITY SYNTHESIS</span>
                  <span className={styles.synthMeta}>{synthResult.method === 'ai' ? '✦ AI' : '◎ Rule-based'} · {synthResult.entryCount} entr{synthResult.entryCount === 1 ? 'y' : 'ies'}</span>
                </div>

                <div className={styles.synthGrid}>
                  <div className={styles.synthField}>
                    <span className={styles.synthFieldLabel}>ARCHETYPE</span>
                    <span className={styles.synthArchetype}>{synthResult.archetype}</span>
                  </div>
                  <div className={styles.synthField}>
                    <span className={styles.synthFieldLabel}>DOMINANT EMOTION</span>
                    <span className={styles.synthEmotion}>{synthResult.dominantEmotion}</span>
                  </div>
                </div>

                <div className={styles.synthMetaRow}>
                  {synthResult.pireStage && (
                    <span className={styles.synthChip}>PIRE · {synthResult.pireStage}</span>
                  )}
                  {synthResult.languageMix && (
                    <span className={styles.synthChip}>
                      {['english', 'kiswahili', 'sheng']
                        .filter(k => synthResult.languageMix[k])
                        .map(k => k === 'kiswahili' ? 'SW' : k.slice(0, 2).toUpperCase())
                        .join(' / ')}
                    </span>
                  )}
                  {typeof synthResult.hooksAddedToBook === 'number' && (
                    <span className={styles.synthChipGreen}>+{synthResult.hooksAddedToBook} hook(s)</span>
                  )}
                </div>

                {synthResult.duality && (synthResult.duality.what || synthResult.duality.whatNot) && (
                  <div className={styles.synthSection}>
                    <span className={styles.synthFieldLabel}>DUALITY</span>
                    {synthResult.duality.what && (
                      <p className={styles.synthText}><strong className={styles.synthWhat}>CLAIM</strong> {synthResult.duality.what}</p>
                    )}
                    {synthResult.duality.whatNot && (
                      <p className={styles.synthText}><strong className={styles.synthWhatNot}>REFUSE</strong> {synthResult.duality.whatNot}</p>
                    )}
                  </div>
                )}

                {synthResult.mainIdea && (
                  <div className={styles.synthSection}>
                    <span className={styles.synthFieldLabel}>MAIN IDEA →</span>
                    <p className={styles.synthText}>{synthResult.mainIdea}</p>
                  </div>
                )}
                {synthResult.emotionalTruth && (
                  <div className={styles.synthSection}>
                    <span className={styles.synthFieldLabel}>EMOTIONAL TRUTH →</span>
                    <p className={styles.synthText}>{synthResult.emotionalTruth}</p>
                  </div>
                )}
                {synthResult.socialConflict && (
                  <div className={styles.synthSection}>
                    <span className={styles.synthFieldLabel}>SOCIAL CONFLICT →</span>
                    <p className={styles.synthText}>{synthResult.socialConflict}</p>
                  </div>
                )}
                {synthResult.highVoltageLines?.length > 0 ? (
                  <div className={styles.synthSection}>
                    <span className={styles.synthFieldLabel}>HIGH-VOLTAGE LINES</span>
                    {synthResult.highVoltageLines.map((line, i) => (
                      <div key={i} className={styles.voltageRow}>
                        <span className={styles.voltageScore}>{Math.round((line.score || 0) * 100)}</span>
                        <p className={[styles.synthText, styles.synthHook].join(' ')}>"{line.text}"</p>
                        <button
                          className={styles.voltageAdd}
                          onClick={() => saveHookLine(line.text)}
                          title="Save to Hook Book"
                        >+</button>
                      </div>
                    ))}
                  </div>
                ) : synthResult.hookSuggestion && (
                  <div className={styles.synthSection}>
                    <span className={styles.synthFieldLabel}>HOOK CANDIDATE →</span>
                    <p className={[styles.synthText, styles.synthHook].join(' ')}>"{synthResult.hookSuggestion}"</p>
                  </div>
                )}
                {synthResult.subThemes?.length > 0 && (
                  <div className={styles.synthSection}>
                    <span className={styles.synthFieldLabel}>SUB-THEMES</span>
                    <div className={styles.synthThemes}>
                      {synthResult.subThemes.map((t, i) => <span key={i} className={styles.synthThemeChip}>{t}</span>)}
                    </div>
                  </div>
                )}

                <button
                  className={styles.loadCockpitBtn}
                  onClick={() => onContinue(synthResult)}
                >
                  Load into Cockpit → Continue
                </button>
              </div>
            )}

            {synthResult?.error && (
              <p className={styles.synthErr}>{synthResult.error}</p>
            )}
          </div>
        )}

      </div>
    </div>
  )
}
