export type ThemePreference = 'light' | 'dark' | 'system'

// Preset accents live in index.css as [data-accent] blocks; `swatch` is only
// what the picker shows (light value, dark value).
export const ACCENT_PRESETS = [
  { id: 'graphite', label: 'Graphite', swatch: ['#18181b', '#f4f4f5'] },
  { id: 'blue', label: 'Blue', swatch: ['#2563eb', '#60a5fa'] },
  { id: 'violet', label: 'Violet', swatch: ['#7c3aed', '#a78bfa'] },
  { id: 'teal', label: 'Teal', swatch: ['#0f766e', '#2dd4bf'] },
  { id: 'rose', label: 'Rose', swatch: ['#e11d48', '#fb7185'] },
  { id: 'amber', label: 'Amber', swatch: ['#b45309', '#fbbf24'] },
] as const

export type AccentPreset = (typeof ACCENT_PRESETS)[number]['id']
// A preset id, or any `#rrggbb` the user picked.
export type AccentPreference = AccentPreset | `#${string}`

const DEFAULT_ACCENT: AccentPreset = 'graphite'
const ACCENT_VARS = ['--accent', '--accent-hover', '--accent-contrast'] as const
const PAGE_BACKGROUND = { light: '#f6f6f7', dark: '#0f0f10' }

const isHex = (value: string): value is `#${string}` => /^#[0-9a-f]{6}$/i.test(value)
const isPreset = (value: string): value is AccentPreset => ACCENT_PRESETS.some(p => p.id === value)

export function getStoredTheme(): ThemePreference {
  try {
    const saved = localStorage.getItem('theme')
    if (saved === 'light' || saved === 'dark' || saved === 'system') {
      return saved
    }
  } catch { /* localStorage may be unavailable in private contexts */ }
  return 'system'
}

export function getStoredAccent(): AccentPreference {
  try {
    const saved = localStorage.getItem('accent')
    if (saved && (isPreset(saved) || isHex(saved))) return saved
  } catch { /* localStorage may be unavailable in private contexts */ }
  return DEFAULT_ACCENT
}

type Rgb = [number, number, number]
const toRgb = (hex: string): Rgb => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as Rgb
const toHex = (rgb: Rgb) => `#${rgb.map(c => Math.round(c).toString(16).padStart(2, '0')).join('')}`
const mix = (a: Rgb, b: Rgb, amount: number): Rgb => a.map((c, i) => c + (b[i] - c) * amount) as Rgb
const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map(c => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

const WHITE: Rgb = [255, 255, 255]
const BLACK: Rgb = [0, 0, 0]

// A picked colour is used for links and outlines as well as buttons, so it is
// nudged toward white (dark theme) or black (light theme) until it stands out
// from the page. Most colours pass untouched.
export function customAccentValues(hex: string, dark: boolean) {
  const page = toRgb(dark ? PAGE_BACKGROUND.dark : PAGE_BACKGROUND.light)
  const toward = dark ? WHITE : BLACK
  let accent = toRgb(hex)
  for (let step = 0; step < 12 && contrast(accent, page) < 4.5; step++) accent = mix(accent, toward, 0.12)
  const label = contrast(accent, WHITE) >= contrast(accent, [24, 24, 27]) ? '#ffffff' : '#18181b'
  return { accent: toHex(accent), hover: toHex(mix(accent, toward, 0.16)), contrast: label }
}

export const isDarkActive = () => document.documentElement.classList.contains('dark')

export function applyAccent(preference: AccentPreference, persist = true) {
  const root = document.documentElement
  for (const name of ACCENT_VARS) root.style.removeProperty(name)
  if (isHex(preference)) {
    const values = customAccentValues(preference, isDarkActive())
    root.dataset.accent = 'custom'
    root.style.setProperty('--accent', values.accent)
    root.style.setProperty('--accent-hover', values.hover)
    root.style.setProperty('--accent-contrast', values.contrast)
  } else {
    root.dataset.accent = preference
  }
  if (!persist) return
  try {
    if (preference === DEFAULT_ACCENT) localStorage.removeItem('accent')
    else localStorage.setItem('accent', preference)
  } catch { /* nothing to remember it in */ }
}

export function applyTheme(preference: ThemePreference) {
  const prefersDark =
    window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
  const useDark = preference === 'dark' || (preference === 'system' && prefersDark)

  try {
    if (preference === 'system') {
      localStorage.removeItem('theme')
    } else {
      localStorage.setItem('theme', preference)
    }
  } catch { /* nothing to remember it in */ }

  document.documentElement.classList.toggle('dark', useDark)
  // The browser chrome (phone status bar, installed-app title bar) matches the page.
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', useDark ? PAGE_BACKGROUND.dark : PAGE_BACKGROUND.light)
  // A custom accent is tuned per theme, so it is recomputed on every switch.
  applyAccent(getStoredAccent(), false)
}

export function initTheme() {
  applyTheme(getStoredTheme())
  // Follow the system while the preference is "system".
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
    if (getStoredTheme() === 'system') applyTheme('system')
  })
}

// Flips between light and dark from whatever is showing now (including "system").
export function toggleTheme() {
  applyTheme(isDarkActive() ? 'light' : 'dark')
}
