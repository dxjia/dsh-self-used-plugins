/** Chart design tokens resolved from the host theme, light and dark aware. */

/** One resolved visual theme for charts. */
export interface ChartTheme {
  readonly mode: 'light' | 'dark'
  readonly background: string
  readonly surface: string
  readonly text: string
  readonly textMuted: string
  readonly grid: string
  readonly palette: readonly string[]
  /** Vertical gradient stops for the primary series, brightest first. */
  readonly primaryGradient: readonly [string, string]
  readonly positive: string
  readonly negative: string
  readonly tooltipBackground: string
  readonly tooltipText: string
}

/** Categorical palette shared by both modes; chosen to read on either ground. */
const PALETTE = ['#2ec4b6', '#7c6cf0', '#f5b942', '#f4695f', '#4c8dff', '#48b881', '#b07cf0', '#e58a4e'] as const

const DARK: Omit<ChartTheme, 'background' | 'surface'> = {
  mode: 'dark',
  text: '#e8edf7',
  textMuted: '#8b97ad',
  grid: 'rgba(255, 255, 255, 0.07)',
  palette: PALETTE,
  primaryGradient: ['#39d3c3', '#0f6e78'],
  positive: '#2ec4b6',
  negative: '#f4695f',
  tooltipBackground: '#f4f6fb',
  tooltipText: '#101828',
}

const LIGHT: Omit<ChartTheme, 'background' | 'surface'> = {
  mode: 'light',
  text: '#101828',
  textMuted: '#667085',
  grid: 'rgba(16, 24, 40, 0.08)',
  palette: PALETTE,
  primaryGradient: ['#8ae6dc', '#1f9d95'],
  positive: '#1f9d95',
  negative: '#e5533d',
  tooltipBackground: '#101828',
  tooltipText: '#f4f6fb',
}

/** Read one CSS custom property from the document root. */
function token(name: string): string {
  if (typeof document === 'undefined') return ''
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}

/** Parse a css color into rgb components; undefined when unparseable. */
function parseColor(value: string): [number, number, number] | undefined {
  const text = value.trim()
  if (text === '') return undefined
  const rgb = /^rgba?\(([^)]+)\)$/.exec(text)
  if (rgb !== null) {
    const parts = rgb[1]!.split(',').map(part => Number.parseFloat(part))
    if (parts.length < 3 || parts.some(part => Number.isNaN(part))) return undefined
    return [parts[0]!, parts[1]!, parts[2]!]
  }
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text)
  if (hex !== null) {
    const raw = hex[1]!
    if (raw.length === 3) {
      return [Number.parseInt(raw[0]! + raw[0]!, 16), Number.parseInt(raw[1]! + raw[1]!, 16), Number.parseInt(raw[2]! + raw[2]!, 16)]
    }
    return [Number.parseInt(raw.slice(0, 2), 16), Number.parseInt(raw.slice(2, 4), 16), Number.parseInt(raw.slice(4, 6), 16)]
  }
  return undefined
}

/** Perceived luminance in 0..1. */
function luminance([r, g, b]: [number, number, number]): number {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
}

/**
 * Resolve the chart theme from the host palette. The mode is inferred from the
 * luminance of the host surface colour, so it follows whatever theme the host
 * applies without needing a dedicated flag.
 */
export function readChartTheme(): ChartTheme {
  const surface = token('--dsw-alias-bg-layer-1') || token('--dsw-alias-bg-layer-2')
  const background = token('--dsw-alias-bg-base') || surface
  const rgb = parseColor(surface) ?? parseColor(background)
  const isDark = rgb === undefined ? true : luminance(rgb) < 0.5
  const base = isDark ? DARK : LIGHT
  return {
    ...base,
    background: 'transparent',
    surface: surface === '' ? (isDark ? '#161c2b' : '#ffffff') : surface,
  }
}

/** Vega configuration that gives every chart the flat, quiet dashboard look. */
export function chartConfig(theme: ChartTheme): Record<string, unknown> {
  return {
    background: 'transparent',
    font: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
    range: { category: [...theme.palette] },
    // Vega ignores a null stroke and falls back to a grey frame; transparent
    // is the only value that actually removes the plot border.
    view: { stroke: 'transparent', strokeWidth: 0 },
    // Vega-Lite tags the plot area with style 'cell', whose default stroke is
    // the grey frame; override it here or every chart keeps a box.
    style: { cell: { stroke: 'transparent', fill: 'transparent' } },
    // Roomier bands: dense category lists otherwise read as a solid block.
    bandPaddingInner: 0.34,
    bandPaddingOuter: 0.12,
    axis: {
      domain: false,
      ticks: false,
      grid: true,
      gridColor: theme.grid,
      gridWidth: 1,
      gridDash: [],
      labelColor: theme.textMuted,
      labelFontSize: 11,
      labelPadding: 7,
      labelLimit: 180,
      titleColor: theme.textMuted,
      titleFontSize: 11,
      titleFontWeight: 500,
      titlePadding: 10,
      tickSize: 0,
      domainWidth: 0,
    },
    axisX: { grid: false },
    axisY: { grid: true, domain: false },
    legend: {
      orient: 'right',
      symbolType: 'square',
      symbolSize: 90,
      labelColor: theme.text,
      labelFontSize: 11,
      labelLimit: 160,
      titleColor: theme.textMuted,
      titleFontSize: 11,
      titleFontWeight: 500,
      padding: 0,
      offset: 14,
      rowPadding: 4,
      columnPadding: 6,
    },
    title: { color: theme.text, fontSize: 13, fontWeight: 600, anchor: 'start', offset: 8 },
  }
}