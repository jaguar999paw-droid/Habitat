/**
 * Icon.jsx — Habitat's local SVG icon system.
 *
 * No icon-library dependency: every glyph is a small, tree-shake-friendly inline
 * SVG. Decorative icons are aria-hidden by default; pass `label` when the icon
 * is the only content of a control.
 *
 * Usage:
 *   <Icon name="sparkles" size={18} />
 *   <Icon name="save" label="Save session" />
 */
import styles from './ui.module.css'

const PATHS = {
  logo: (
    <>
      <path d="M12 2.6 20.2 7v10L12 21.4 3.8 17V7L12 2.6Z" />
      <path d="M8.2 8.2v7.6M15.8 8.2v7.6M8.2 12h7.6" />
    </>
  ),
  sparkles: (
    <>
      <path d="m12 3 1.7 4.3L18 9l-4.3 1.7L12 15l-1.7-4.3L6 9l4.3-1.7L12 3Z" />
      <path d="M19 14.5 19.8 17 22 17.8 19.8 18.6 19 21l-.8-2.4L16 17.8l2.2-.8.8-2.5Z" />
      <path d="M5 14.5 5.7 16.6 8 17.4 5.7 18.2 5 20.3l-.7-2.1L2 17.4l2.3-.8L5 14.5Z" />
    </>
  ),
  flame: <path d="M12 22c4.4 0 7-2.8 7-6.4 0-3.4-2.3-5.4-3.7-7.4-.8-1.1-1.4-2.2-1.4-3.6 0-.6.1-1.1.3-1.6-3.2 1.5-5.4 4.2-5.4 7.2 0 2 .8 3.3 1.9 4.5-.7.2-1.5.1-2.2-.2-1 .9-1.5 2.3-1.5 3.6C7 19.4 9.2 22 12 22Z" />,
  wave: (
    <>
      <path d="M2 12c2.4 0 2.4-5 4.8-5s2.4 10 4.8 10 2.4-10 4.8-10S18.8 12 22 12" />
    </>
  ),
  bolt: <path d="M13 2 4.5 13.5H11l-1 8.5 8.5-11.5H12l1-8.5Z" />,
  heart: <path d="M20.8 5.6a5.2 5.2 0 0 0-7.4 0L12 7l-1.4-1.4a5.2 5.2 0 0 0-7.4 7.4L12 21.4l8.8-8.4a5.2 5.2 0 0 0 0-7.4Z" />,
  peace: (
    <>
      <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z" />
      <path d="M12 3v18M12 12 5.6 18.4M12 12l6.4 6.4" />
    </>
  ),
  help: (
    <>
      <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z" />
      <path d="M9.6 9a2.5 2.5 0 1 1 3.4 2.3c-.7.3-1 .9-1 1.7v.5" />
      <path d="M12 17h.01" />
    </>
  ),
  hope: (
    <>
      <path d="M12 2v2M4.9 4.9l1.4 1.4M2 12h2M19.1 4.9l-1.4 1.4M22 12h-2" />
      <path d="M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z" />
      <path d="M12 13v9M8 18h8" />
    </>
  ),
  shame: <path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5 8.5 8.5 0 1 0 20.5 14.2Z" />,
  longing: <path d="M12 2.5S5.5 9.2 5.5 14a6.5 6.5 0 0 0 13 0c0-4.8-6.5-11.5-6.5-11.5Z" />,
  search: (
    <>
      <path d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z" />
      <path d="m21 21-4.3-4.3" />
    </>
  ),
  bridge: (
    <>
      <path d="M3 19V9a9 9 0 0 1 18 0v10" />
      <path d="M3 15h18M7 15v4M12 15v4M17 15v4" />
    </>
  ),
  mic: (
    <>
      <rect x="9" y="2" width="6" height="12" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v4M8 22h8" />
    </>
  ),
  crown: <path d="m3 7 4.2 3.2L12 4l4.8 6.2L21 7l-1.7 11H4.7L3 7Z" />,
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.6 2.6 3.9 5.7 3.9 9s-1.3 6.4-3.9 9c-2.6-2.6-3.9-5.7-3.9-9S9.4 5.6 12 3Z" />
    </>
  ),
  eye: (
    <>
      <path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Z" />
      <circle cx="12" cy="12" r="2.6" />
    </>
  ),
  eyeOff: (
    <>
      <path d="M3 3l18 18" />
      <path d="M10.6 6.2A10.7 10.7 0 0 1 12 6c6.4 0 10 6 10 6a15.5 15.5 0 0 1-3 3.5M6.2 7.3C3.6 9 2 12 2 12s3.6 6 10 6c1.2 0 2.3-.2 3.3-.6" />
    </>
  ),
  check: <path d="m4 12.5 5 5L20 6.5" />,
  x: <path d="M5 5l14 14M19 5 5 19" />,
  alert: (
    <>
      <path d="M12 3 2.5 20h19L12 3Z" />
      <path d="M12 9v5M12 17.5h.01" />
    </>
  ),
  arrowRight: <path d="M4 12h16M14 6l6 6-6 6" />,
  arrowDown: <path d="M12 4v16M6 14l6 6 6-6" />,
  copy: (
    <>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" />
    </>
  ),
  download: <path d="M12 3v12m0 0 4.5-4.5M12 15l-4.5-4.5M4 20h16" />,
  save: (
    <>
      <path d="M4 3h13l3 3v15H4V3Z" />
      <path d="M8 3v6h8V3M8 21v-7h8v7" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 11a8 8 0 1 0-2.3 6.7" />
      <path d="M20 4v7h-7" />
    </>
  ),
  plus: <path d="M12 4v16M4 12h16" />,
  close: <path d="M5 5l14 14M19 5 5 19" />,
  music: (
    <>
      <path d="M9 18V5l11-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="17" cy="16" r="3" />
    </>
  ),
  book: (
    <>
      <path d="M4 4h7a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H4V4Z" />
      <path d="M20 4h-3a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h4V4Z" />
    </>
  ),
  pen: <path d="m15 4 5 5L8 21H3v-5L15 4Z" />,
  play: <path d="M7 4.5v15L20 12 7 4.5Z" />,
  pause: <path d="M8 4v16M16 4v16" />,
  timer: (
    <>
      <circle cx="12" cy="13" r="8" />
      <path d="M12 9v4l3 2M9 2h6" />
    </>
  ),
  library: (
    <>
      <path d="M4 4v16M8 4v16M12 4v16" />
      <path d="m16 5 4 1-3 14-4-1 3-14Z" />
    </>
  ),
  delta: <path d="M4 19 12 4l8 15H4Z" />,
  sliders: (
    <>
      <path d="M4 6h16M4 12h16M4 18h16" />
      <circle cx="8" cy="6" r="2" />
      <circle cx="16" cy="12" r="2" />
      <circle cx="10" cy="18" r="2" />
    </>
  ),
  send: <path d="M4 4l17 8-17 8 3-8-3-8Z" />,
  lock: (
    <>
      <rect x="4" y="10" width="16" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </>
  ),
  trash: (
    <>
      <path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14" />
    </>
  ),
  chevronDown: <path d="m6 9 6 6 6-6" />,
  chevronUp: <path d="m6 15 6-6 6 6" />,
}

export default function Icon({
  name,
  size = 18,
  strokeWidth = 1.8,
  label,
  className = '',
  ...rest
}) {
  const glyph = PATHS[name] || PATHS.logo
  const labelled = Boolean(label)
  return (
    <svg
      className={[styles.icon, className].filter(Boolean).join(' ')}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={labelled ? 'img' : undefined}
      aria-label={labelled ? label : undefined}
      aria-hidden={labelled ? undefined : true}
      focusable="false"
      {...rest}
    >
      {labelled && <title>{label}</title>}
      {glyph}
    </svg>
  )
}

export { PATHS as ICON_PATHS }
