/**
 * Primitives.jsx — small graphical-UI kit used across Habitat.
 * Icons are local SVGs (no icon-library dependency).
 */
import Icon from './Icon'
import styles from './ui.module.css'

export function IconButton({
  icon,
  label,
  children,
  variant = 'default',
  size = 16,
  className = '',
  type = 'button',
  ...rest
}) {
  return (
    <button
      type={type}
      className={[styles.iconBtn, styles[variant] || '', className].filter(Boolean).join(' ')}
      aria-label={label}
      title={label}
      {...rest}
    >
      <Icon name={icon} size={size} />
      {children}
    </button>
  )
}

export function Badge({ children, tone = 'default', icon }) {
  const toneClass = {
    green: styles.badgeGreen,
    magenta: styles.badgeMagenta,
    warning: styles.badgeWarning,
    error: styles.badgeError,
  }[tone] || ''
  return (
    <span className={[styles.badge, toneClass].join(' ')}>
      {icon && <Icon name={icon} size={11} />}
      {children}
    </span>
  )
}

export function StatusDot({ status = 'active', label }) {
  return (
    <span
      className={styles.statusDot}
      data-status={status}
      role="img"
      aria-label={label || status}
      title={label || status}
    />
  )
}

export function Chip({ children, icon }) {
  return (
    <span className={styles.chip}>
      {icon && <Icon name={icon} size={12} />}
      {children}
    </span>
  )
}

export { Icon }
export default Icon
