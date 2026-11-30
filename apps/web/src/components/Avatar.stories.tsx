import type { Meta, StoryObj } from '@storybook/react-vite'
import { Avatar } from './Avatar'

const meta = {
  title: 'Components/Avatar',
  component: Avatar,
  args: { url: null, name: 'Demo User', size: 72 },
  parameters: { docs: { description: { component: 'Round profile photo; falls back to the first initial, or a dot when there is no name.' } } },
} satisfies Meta<typeof Avatar>

export default meta
type Story = StoryObj<typeof meta>

export const Initial: Story = {}
export const Small: Story = { args: { size: 36 } }
export const NoName: Story = { args: { name: null, size: 36 } }
