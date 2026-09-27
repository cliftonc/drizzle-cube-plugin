# Theming the drizzle-cube client

Theming is CSS-only. There is **no `theme` prop** on `CubeProvider` or `AnalyticsDashboard`.
Every component reads semantic `--dc-*` custom properties, which are defined in
`drizzle-cube/client/styles.css`. You change the look by overriding those variables. Chart series
colours are separate: they come from `DashboardConfig.colorPalette` (see dashboard-config.md).

## Built-in themes

| Theme | Selector that activates it |
|---|---|
| light (default) | `:root` |
| dark | `[data-theme="dark"]`, `.dark`, or `html.dark` |
| neon | `[data-theme="neon"]` or `html.neon` |

The `data-theme` attribute works on **any element**, so `<div data-theme="dark">` themes just the
subtree containing a dashboard. The `.dark` class also works on any element. The `neon` class
only works on `<html>`.

If your app already toggles Tailwind's `dark` class on `<html>`, drizzle-cube follows it with no
extra work.

## Overriding variables

Override the variables in your own CSS, loaded **after** `styles.css`:

```css
:root {
  --dc-primary: #7c3aed;
  --dc-primary-hover: #6d28d9;
  --dc-surface: #ffffff;
  --dc-border: #e4e4e7;
  --dc-radius-sm: 0.25rem;  /* corner radius used by every dc:rounded-* utility */
  --dc-radius-md: 0.375rem;
  --dc-radius-lg: 0.5rem;
}
[data-theme="dark"], .dark {
  --dc-primary: #a78bfa;
  --dc-surface: #18181b;
  --dc-surface-secondary: #27272a;
  --dc-text: #fafafa;
  --dc-border: #3f3f46;
}
```

The variable groups (see `dist/client/styles.css` for the full list and defaults):

| Group | Variables |
|---|---|
| Surfaces | `--dc-surface`, `-surface-secondary`, `-surface-tertiary`, `-surface-hover`, `-card-bg`, `-card-bg-hover`, `-card-border`, `-card-border-hover` |
| Text | `--dc-text`, `-text-secondary`, `-text-muted`, `-text-disabled` |
| Borders | `--dc-border`, `-border-secondary`, `-border-hover` |
| Brand | `--dc-primary`, `-primary-hover`, `-primary-content` (text on primary), `--dc-accent`, `-accent-hover`, `-accent-bg`, `-accent-border`, `-accent-text` |
| States | `--dc-success`, `-warning`, `-error`, `-info` each with `-bg` and `-border`; `--dc-danger`, `-danger-hover`, `-danger-bg` |
| Field chips | `--dc-dimension-*`, `--dc-time-dimension-*`, `--dc-measure-*`, `--dc-filter-*` (each `-bg`, `-text`, `-border`) |
| Misc | `--dc-muted`, `-muted-bg`, `-muted-border`, `--dc-overlay`, `-overlay-light`, `--dc-shadow-sm` … `-2xl`, `--dc-ai-gradient-start`/`-end` |
| Shape | `--dc-radius-sm`, `--dc-radius-md`, `--dc-radius-lg` (defaults are nearly square: 0.125/0.1875/0.25rem; neon uses 0) |

To map a DaisyUI theme onto these variables, point them at DaisyUI's colours, for example
`--dc-surface: var(--color-base-100); --dc-primary: var(--color-primary);`.

## From JavaScript

```tsx
// useBrandTheme.tsx
import { useEffect } from 'react'
import { applyTheme, setTheme, watchThemeChanges, type Theme } from 'drizzle-cube/client'

export function useBrandTheme(mode: Theme) {
  useEffect(() => {
    setTheme(mode) // sets <html data-theme> + class, persists to localStorage('theme')
    applyTheme({ name: 'brand', colors: { primary: '#7c3aed', primaryHover: '#6d28d9' } }) // inline --dc-* on <html>
  }, [mode])

  useEffect(() => watchThemeChanges((t) => console.debug('drizzle-cube theme is now', t)), [])
}
```

| Function | Behaviour |
|---|---|
| `setTheme('light' \| 'dark' \| 'neon')` | Sets `data-theme` and the class on `<html>`, and **writes `localStorage.theme`**. Skip it if your app owns theme persistence; set the attribute yourself instead |
| `getTheme()` | Resolves the theme from `localStorage.theme`, then `data-theme`, then `.dark`/`.neon`, then `prefers-color-scheme` |
| `applyTheme({ name, colors })` | Writes each camelCase token as an inline `--dc-kebab-case` variable on `<html>`. Inline styles beat every stylesheet, so this overrides light and dark alike until `resetTheme()` |
| `setThemeVariable('primary', '#…')` / `getThemeVariable('primary')` | Set or read one variable, without the `--dc-` prefix |
| `resetTheme()` | Removes all inline `--dc-*` variables |
| `watchThemeChanges(cb)` | Observes `<html>` class/`data-theme` and the OS preference. Returns an unsubscribe function |
| `THEME_PRESETS` | `{ light, dark, neon }` sample `ThemeConfig`s |
| `useTheme()` | React hook that returns `{ theme, setTheme }` and re-renders when the theme changes |

`applyTheme` accepts only the `ThemeColorTokens` keys (surfaces, text, borders, primary, states,
danger, overlay). Set other variables such as radius, accent or field chips in CSS, or with
`setThemeVariable`.

## Things to know

- The stylesheet namespaces its Tailwind utilities (`dc:flex`, `bg-dc-surface`) and ships no
  reset, so it neither restyles your app nor depends on your Tailwind setup. Your global CSS can
  still leak in. For example, a global `table { … }` or `button { … }` rule applies inside
  portlets too.
- Charts use palette colours, not theme variables. Pick a palette that reads well on both
  backgrounds (e.g. `'vibrant'`, `'d3Tableau10'`), or set per-chart `displayConfig.colors`.
- Markdown portlets with `transparentBackground: true` inherit your page background.
