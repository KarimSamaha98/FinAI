import type { StorybookConfig } from '@storybook/react-vite'

const config: StorybookConfig = {
  framework: '@storybook/react-vite',
  stories: ['../src/stories/**/*.mdx', '../src/**/*.stories.@(ts|tsx)'],
  addons: ['@storybook/addon-docs', '@storybook/addon-a11y'],
  staticDirs: ['../public'],
  core: { disableTelemetry: true },
  async viteFinal(config) {
    // The app's vite.config adds the PWA plugin (service worker + manifest),
    // which has no business in Storybook. Drop it, keep everything else.
    const isPwa = (plugin: unknown) =>
      !!plugin && typeof plugin === 'object' && 'name' in plugin && String((plugin as { name: string }).name).startsWith('vite-plugin-pwa')
    config.plugins = (config.plugins ?? []).flat().filter((plugin) => !isPwa(plugin))
    // Keep native light-dark() (see build.cssTarget in vite.config.ts):
    // Storybook sets its own build target, so restate the CSS one here.
    config.build = { ...config.build, cssTarget: ['chrome123', 'edge123', 'firefox120', 'safari17.5'] }
    return config
  },
}

export default config
