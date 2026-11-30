# Frugal AI design system

Frugal AI uses a web-native design language for a data-dense finance app: a neutral canvas, bordered
surfaces, a 14px Inter text scale, compact rectangular controls, solid overlays, and a restrained forest-green
accent, with a strict teal/coral money palette. (Earlier versions followed iOS conventions; those were
replaced in the Storybook PR.)

**The living reference is Storybook.** It renders the app's real components and CSS, in light, dark, or both
side by side:

```bash
pnpm storybook          # http://localhost:6006
pnpm build-storybook    # static site in apps/web/storybook-static
```

Start with **Introduction** (the rules of the visual language), then **Foundations** (tokens) and
**Components**.

> `Frugal-AI-Design-System.pdf`, `design-system.html` and `build.py` in this folder are an earlier static
> snapshot (navy brand, pre-Storybook). They are kept for history; where they disagree with Storybook,
> Storybook wins.

## Where it lives

| File | What |
| --- | --- |
| `apps/web/src/index.css` | Token layer (one `light-dark()` declaration per color), Increase Contrast and Reduce Transparency overrides, base type, form fields, checkbox. |
| `apps/web/src/styles/components.css` | Every component, in sections. Values reference tokens only. |
| `apps/web/src/components/` | Shared React components (`Page`, `PageHeader`, `Card`, `Button`, `IconButton`, `Stat`, `EmptyState`, `Skeleton`, …), each with a `*.stories.tsx`. |
| `apps/web/src/stories/` | Storybook docs pages (MDX), specimen helpers and fixtures. |
| `apps/web/src/lib/theme.ts` | Appearance preference (System / Light / Dark). |

## Tokens in one minute

1. **Primitives:** Apple system colors (`--sys-*`) and their increased-contrast twins (`--sys-*-ic`), grays,
   the brand (`--brand-fill`, `--brand-text`, plus `-ic` twins) and money (`--money-in`, `--money-out`).
2. **Semantic:** backgrounds, labels, fills, separators, control strokes, tint (`--tint-fill`, `--tint-text`,
   `--tint-soft`), status, overlays (`--overlay-*`), type styles, radii, spacing, page widths, motion.
3. **App aliases:** `--bg`, `--surface`, `--surface-raised`, `--text`, `--text-muted`, `--border`, `--accent`,
   `--accent-text`, `--danger`, `--success`, `--amount-positive`, `--outflow`.

## Theming

Every color token is `light-dark(light, dark)`, resolved by `color-scheme`: the OS by default,
`<html data-theme="light|dark">` when forced (Settings → Appearance, stored in `localStorage` as
`frugal.theme`, applied before first paint by a script in `index.html`), or any element with
`color-scheme: dark` for a dark subtree. `vite.config.ts` sets `build.cssTarget` to browsers with native
`light-dark()` support so the minifier doesn't polyfill it.

## Rules (summary; full version in Storybook → Introduction)

- Every screen is a `Page` (narrow / default / wide) that starts with a `PageHeader`; the back button leads;
  multi-step flows add a `Stepper`.
- Sections are `Card`s with a `title` and optional `description` and `action`.
- At most one `primary` button per view; destructive actions use `danger` and are never primary.
- Tint = interactive. Teal = money in. Coral = money out, in charts. Red = errors, destructive, money owed.
  Yellow = waiting on the user. Balances stay in the label color unless negative. Each account is marked
  by a solid square in its colour (white type icon) next to its name, everywhere it appears.
- Web conventions: labelled bordered fields, 8px-corner buttons, menus anchored to rows, dialogs with a footer;
  no translucency or action sheets. Destructive actions confirm with a ConfirmDialog.
- Loading, empty and error states for every async region (`Skeleton` / `LoadingState`, `EmptyState`, `Alert`).
- Tokens, not values; inline `style` only for runtime values.
- No native form controls: `FieldSelect`, `FieldDatePicker`, `SuggestInput` in forms; `SelectDropdown`,
  `MultiSelectDropdown`, `DatePickerDropdown` in filter bars.
- Before merging, check light, dark, Increase Contrast, Reduce Transparency and Reduce Motion.
