import type { Preview } from '@storybook/react-vite'
import { MemoryRouter } from 'react-router-dom'
import '../src/index.css'
import '../src/styles/components.css'
import './storybook.css'

type Theme = 'light' | 'dark' | 'side-by-side'

const preview: Preview = {
  parameters: {
    layout: 'padded',
    controls: { expanded: true, matchers: { color: /(background|color)$/i } },
    options: {
      storySort: {
        order: ['Introduction', 'Foundations', ['Colors', 'Typography', 'Layout & shape', 'Motion', 'Icons'], 'Components', 'Patterns'],
      },
    },
    a11y: { test: 'todo' },
  },
  globalTypes: {
    theme: {
      description: 'Appearance (sets <html data-theme>, like Settings → Appearance)',
      toolbar: {
        title: 'Theme',
        icon: 'mirror',
        items: [
          { value: 'light', title: 'Light', icon: 'sun' },
          { value: 'dark', title: 'Dark', icon: 'moon' },
          { value: 'side-by-side', title: 'Light + dark', icon: 'sidebyside' },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { theme: 'light' },
  decorators: [
    (Story, context) => {
      const theme = (context.globals.theme ?? 'light') as Theme
      const docs = context.viewMode === 'docs'
      // Light/dark come from color-scheme (index.css), so the whole canvas
      // follows <html data-theme>; side-by-side scopes color-scheme per pane.
      document.documentElement.setAttribute('data-theme', theme === 'dark' ? 'dark' : 'light')
      const story = (
        <MemoryRouter>
          <Story />
        </MemoryRouter>
      )
      if (theme === 'side-by-side' && !docs) {
        return (
          <div className="sb-side-by-side">
            <div className="sb-pane" style={{ colorScheme: 'light' }}>
              {story}
            </div>
            <div className="sb-pane" style={{ colorScheme: 'dark' }}>
              <MemoryRouter>
                <Story />
              </MemoryRouter>
            </div>
          </div>
        )
      }
      return story
    },
  ],
}

export default preview
