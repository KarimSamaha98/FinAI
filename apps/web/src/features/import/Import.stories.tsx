import type { Meta, StoryObj } from '@storybook/react-vite'
import { ProfileWizard } from './ProfileWizard'
import { CategorizationDeck } from './CategorizationDeck'
import { ImportReview } from './ImportReview'
import { UploadDropzone } from './UploadDropzone'
import { Stepper } from '../../components/Stepper'
import { accounts, categories } from '../../stories/fixtures'

/** A CIBC-style export (no header row; separate money out / money in columns). */
const SAMPLE = [
  ['2026-11-21', 'UBER CANADA GUELPH, ON', '22.86', '', '5268********5532'],
  ['2026-11-17', 'PAYMENT THANK YOU/PAIEMEN T MERCI', '', '958.59', '5268********5532'],
  ['2026-11-09', 'PRE AUTHORIZED PAYMENT - THANK YOU', '', '737.97', '5268********5532'],
  ['2026-10-25', 'AMAZON.CA MISSISSAUGA, ON', '160.50', '', '5268********5532'],
  ['2026-10-14', 'PETRO-CANADA #5078 WATERLOO, ON', '54.14', '', '5268********5532'],
  ['2026-10-01', 'THE CACTUS TORONTO, ON', '300.26', '', '5268********5532'],
]

const rows = SAMPLE.map((r, i) => ({
  rowIndex: i,
  date: r[0],
  amount: r[2] ? -Number(r[2]) : Number(r[3]),
  currencyCode: 'CAD',
  description: r[1],
  suggestedCategoryId: i === 3 ? categories[0].id : null,
}))

/**
 * The CSV import flow's screens. The column mapper reads its sample through
 * the API, so these stories answer that request locally.
 */
const meta = {
  title: 'Patterns/Import',
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => {
      const realFetch = window.fetch
      window.fetch = async (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
        if (url.includes('/import-profiles/preview-raw-rows')) {
          return new Response(JSON.stringify({ headerRow: null, sampleRows: SAMPLE }), { headers: { 'Content-Type': 'application/json' } })
        }
        return realFetch(input, init)
      }
      return <Story />
    },
  ],
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

const steps = ['Upload', 'Account', 'Columns', 'Categorize', 'Review']

export const Upload: Story = {
  render: () => (
    <div className="stack" style={{ maxWidth: 640 }}>
      <Stepper steps={steps} current={0} />
      <UploadDropzone uploading={false} onFile={() => {}} />
    </div>
  ),
}

/** Guesses map this file with no clicks: date, description, money out / in. */
export const ColumnMapper: Story = {
  render: () => (
    <div className="stack" style={{ maxWidth: 960 }}>
      <Stepper steps={steps} current={2} />
      <ProfileWizard
        accountId={accounts[0].id}
        account={accounts[0]}
        accountCurrency="CAD"
        defaultName="Everyday Checking CSV"
        uploadedFileId="00000000-0000-4000-8000-000000000999"
        onCreated={async () => {}}
        onCancel={() => {}}
      />
    </div>
  ),
}

export const Categorize: Story = {
  render: () => (
    <div className="import-page stack" style={{ maxWidth: 640 }}>
      <Stepper steps={steps} current={3} />
      <CategorizationDeck rows={rows} categories={categories} onDone={() => {}} />
    </div>
  ),
}

export const Review: Story = {
  render: () => (
    <div className="stack" style={{ maxWidth: 960 }}>
      <Stepper steps={steps} current={4} />
      <ImportReview
        rows={rows}
        skippedDuplicates={2}
        categories={categories}
        choices={Object.fromEntries(rows.map((r) => [r.rowIndex, r.suggestedCategoryId]))}
        onChange={() => {}}
        onConfirm={() => {}}
        committing={false}
      />
    </div>
  ),
}
