import { addons } from 'storybook/manager-api'
import { create } from 'storybook/theming'

addons.setConfig({
  theme: create({
    base: 'light',
    brandTitle: '<span style="display:inline-flex;align-items:center;gap:8px;font-weight:650"><img src="favicon.svg" width="24" height="24" alt="" />Frugal AI</span>',
    brandUrl: '/',
    colorSecondary: '#14532d',
    fontBase: '"Inter", system-ui, sans-serif',
  }),
})
