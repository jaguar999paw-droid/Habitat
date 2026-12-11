/**
 * Landing.jsx — v2.1  Hero screen
 *
 * Art direction:
 * - Floating musical/identity symbol particle field (pure CSS, no canvas)
 * - Animated scanline sweep
 * - Staggered fade-up entrance for each content block
 * - Typewriter pipeline diagram
 * - Bebas Neue ENTER → button (green → magenta ignite)
 * - Glitch effect on logo mark on mount
 */
import { useState, useEffect } from 'react'
import GlitchText from '../components/GlitchText'
import { Icon, IconButton } from '../components/ui'
import styles from './Landing.module.css'

const PARTICLES = [
  '♩','♪','♫','♬','◈','⬡','△','⌬','◇','⟨','⟩',
  '∅','∞','∆','Σ','Ψ','Ω','λ','φ','π','≠','≡',
  '∩','∪','⊕','⊗','⋮','⋯','∴','∵',
]

// Generate stable random positions at module load time
const PARTICLE_DATA = Array.from({ length: 32 }, (_, i) => ({
  symbol: PARTICLES[i % PARTICLES.length],
  left:   `${(i * 3.2 + 1.5) % 98}%`,
  top:    `${(i * 4.7 + 2.3) % 96}%`,
  delay:  `${(i * 0.47) % 6}s`,
  dur:    `${6 + (i % 5) * 1.4}s`,
  size:   `${11 + (i % 4) * 3}px`,
}))

const PIPELINE = ['Identity', 'Persona', 'Message', 'Structure', 'Song']

export default function Landing({ onStart, apiKey, onSaveApiKey, provider, onSetProvider, model, onSetModel, onOpenLibrary }) {
  const [keyInput,  setKeyInput]  = useState(apiKey)
  const [showKey,   setShowKey]   = useState(false)
  const [igniting,  setIgniting]  = useState(false)
  const [pipeIdx,   setPipeIdx]   = useState(0)

  // Pipeline typewriter reveal
  useEffect(() => {
    if (pipeIdx >= PIPELINE.length) return
    const t = setTimeout(() => setPipeIdx(i => i + 1), 280 + pipeIdx * 60)
    return () => clearTimeout(t)
  }, [pipeIdx])

  function handleSave(v) {
    const k = (v ?? keyInput).trim()
    setKeyInput(k)
    onSaveApiKey(k)
  }

  function handleStart() {
    // AI is OPTIONAL. The engine + services run on your identity alone;
    // an API key only upgrades the FINAL songwriting step (and is never required to proceed).
    if (igniting) return
    if (keyInput.trim()) handleSave(keyInput)
    setIgniting(true)
    setTimeout(() => onStart(), 900)
  }

  return (
    <div className={styles.page}>

      {/* ── Particle field ────────────────────────────────────────────────── */}
      <div className={styles.particles} aria-hidden="true">
        {PARTICLE_DATA.map((p, i) => (
          <span
            key={i}
            className={styles.particle}
            style={{
              left: p.left, top: p.top,
              animationDelay: p.delay,
              animationDuration: p.dur,
              fontSize: p.size,
            }}
          >
            {p.symbol}
          </span>
        ))}
      </div>

      {/* ── Scanline sweep ────────────────────────────────────────────────── */}
      <div className={styles.scanline} aria-hidden="true" />

      {/* ── Ambient glows ─────────────────────────────────────────────────── */}
      <div className={styles.glow1} aria-hidden="true" />
      <div className={styles.glow2} aria-hidden="true" />

      {/* ── Main content ──────────────────────────────────────────────────── */}
      <div className={styles.content}>

        {/* Logo */}
        <div className={styles.logo} style={{ animationDelay: '0s' }}>
          <GlitchText text="◈" as="span" className={styles.logoMark} loop />
          <span className={styles.logoText}>Habitat</span>
        </div>

        {/* Headline */}
        <div className={styles.headline} style={{ animationDelay: '0.15s' }}>
          <h1 className={styles.titleLine1}>Structured Creative</h1>
          <GlitchText text="INTELLIGENCE" as="h1" className={styles.titleLine2} loop />
        </div>

        {/* Tagline */}
        <p className={styles.tagline} style={{ animationDelay: '0.3s' }}>
          Songs are not generated.<br />
          <em>They are excavated from identity.</em>
        </p>

        {/* Pipeline typewriter */}
        <div className={styles.pipeline} style={{ animationDelay: '0.45s' }}>
          {PIPELINE.map((step, i) => (
            <span
              key={step}
              className={[styles.pipeItem, i < pipeIdx ? styles.pipeVisible : ''].join(' ')}
            >
              <span className={styles.pipeStep}>{step}</span>
              {i < PIPELINE.length - 1 && (
                <span className={[styles.pipeArrow, i < pipeIdx - 1 ? styles.arrowLit : ''].join(' ')}>→</span>
              )}
            </span>
          ))}
        </div>

        {/* API Setup — OPTIONAL. AI is not required; it only powers the final songwriting step. */}
        <div className={styles.apiBox} style={{ animationDelay: '0.6s' }}>

          <p className={styles.optionalNote}>
            <strong>AI key optional.</strong> The engine and services map your identity on their own.
            Add a key only if you want AI polish at the final songwriting step — you can proceed without one.
          </p>

          {/* Provider selector */}
          <div className={styles.providerRow}>
            {[
              { id: 'claude',  label: '◆ Claude',    sub: 'Anthropic' },
              { id: 'openai',  label: '◇ GPT-4o',   sub: 'OpenAI' },
            ].map(p => (
              <button
                key={p.id}
                className={[styles.providerBtn, provider === p.id ? styles.providerActive : ''].join(' ')}
                onClick={() => onSetProvider(p.id)}
              >
                <span className={styles.providerLabel}>{p.label}</span>
                <span className={styles.providerSub}>{p.sub}</span>
              </button>
            ))}
          </div>

          {/* Claude model selector */}
          {provider === 'claude' && (
            <div className={styles.modelRow}>
              <span className={styles.modelLabel}>MODEL</span>
              {[
                { id: 'claude-sonnet-4-6',         label: 'Sonnet 4.6',  sub: 'recommended' },
                { id: 'claude-haiku-4-5-20251001',  label: 'Haiku 4.5',   sub: 'fastest / cheapest' },
                { id: 'claude-opus-4-6',            label: 'Opus 4.6',    sub: 'Pro tier only' },
              ].map(m => (
                <button
                  key={m.id}
                  className={[styles.modelBtn, model === m.id ? styles.modelActive : ''].join(' ')}
                  onClick={() => onSetModel(m.id)}
                >
                  <span className={styles.modelName}>{m.label}</span>
                  <span className={styles.modelSub}>{m.sub}</span>
                </button>
              ))}
            </div>
          )}

          {/* Key input */}
          <div className={styles.keySection}>
            <label className={styles.keyLabel}>
              {provider === 'claude' ? 'ANTHROPIC API KEY (OPTIONAL)' : 'OPENAI API KEY (OPTIONAL)'}
            </label>
            <div className={styles.keyRow}>
              <input
                className={styles.keyInput}
                type={showKey ? 'text' : 'password'}
                placeholder={provider === 'claude' ? 'sk-ant-api03-...' : 'sk-...'}
                value={keyInput}
                onChange={e => setKeyInput(e.target.value)}
                onBlur={() => handleSave()}
              />
              <button
                className={styles.eyeBtn}
                onClick={() => setShowKey(s => !s)}
                title={showKey ? 'Hide key' : 'Show key'}
                aria-label={showKey ? 'Hide key' : 'Show key'}
              >
                <Icon name={showKey ? 'eyeOff' : 'eye'} size={16} />
              </button>
            </div>
            <p className={styles.keyNote}>Stored in your browser. Sent to the local backend (localhost:3001) which calls the AI API — never leaves your machine. Leave empty to run keyless on the built-in engine.</p>
          </div>
        </div>

        {/* Enter button — always enabled; AI key is optional */}
        <button
          className={[styles.enterBtn, igniting ? styles.igniting : ''].join(' ')}
          onClick={handleStart}
          style={{ animationDelay: '0.75s' }}
        >
          {igniting ? 'LOADING ENGINE...' : 'ENTER → EXCAVATE IDENTITY'}
        </button>

        {!keyInput.trim() && (
          <p className={styles.keyWarning}>No AI key — running keyless on the Habitat engine. AI is optional and applies only at the final songwriting step.</p>
        )}

        {onOpenLibrary && (
          <button className={styles.libraryBtn} onClick={onOpenLibrary} type="button">
            <Icon name="library" size={15} />
            OPEN SONG LIBRARY
          </button>
        )}

        {/* Bottom waveform art */}
        <div className={styles.waveform} aria-hidden="true">
          {Array.from({ length: 24 }).map((_, i) => (
            <span key={i} className={styles.waveBar} style={{
              animationName: `wave${(i % 5) + 1}`,
              animationDelay: `${i * 0.07}s`,
            }} />
          ))}
        </div>

      </div>
    </div>
  )
}
