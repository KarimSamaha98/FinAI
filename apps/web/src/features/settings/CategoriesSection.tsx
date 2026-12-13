import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type PointerEvent } from 'react'
import type { Category, CategoryIconKey } from 'shared-types'
import { Card } from '../../components/Card'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { Badge } from '../../components/Badge'
import { Modal } from '../../components/Modal'
import { IconButton } from '../../components/IconButton'
import { LoadingState } from '../../components/Spinner'
import { GripIcon, PencilIcon, TrashIcon } from '../../components/icons'
import { CategoryIcon } from '../../components/categoryIcons'
import { CATEGORY_ICON_KEYS, DEFAULT_CATEGORY_ICON } from '../../lib/categoryIconKeys'
import { useCategories } from '../../hooks/useCategories'

/** Icon → names of the active categories using it, leaving out `exceptId` (the one being renamed). */
function iconUsage(categories: Category[], exceptId?: string): Map<CategoryIconKey, string[]> {
  const usage = new Map<CategoryIconKey, string[]>()
  for (const c of categories) {
    if (!c.icon || c.id === exceptId) continue
    usage.set(c.icon, [...(usage.get(c.icon) ?? []), c.name])
  }
  return usage
}

/** Name + icon prompt shared by Add and Rename. */
function CategoryNameModal({
  title,
  submitLabel,
  initialName,
  initialIcon,
  takenIcons,
  onSubmit,
  onClose,
}: {
  title: string
  submitLabel: string
  initialName: string
  initialIcon: CategoryIconKey | null
  /** Icons other categories already use, with those categories' names. They can still be picked. */
  takenIcons: Map<CategoryIconKey, string[]>
  onSubmit: (name: string, icon: CategoryIconKey) => Promise<void>
  onClose: () => void
}) {
  const [name, setName] = useState(initialName)
  // A new category starts on the first free icon rather than the Uncategorized tag.
  const [icon, setIcon] = useState<CategoryIconKey>(
    () => initialIcon ?? CATEGORY_ICON_KEYS.find((o) => !takenIcons.has(o.key))?.key ?? DEFAULT_CATEGORY_ICON,
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const trimmed = name.trim()
  const unchanged = trimmed === initialName.trim() && icon === (initialIcon ?? DEFAULT_CATEGORY_ICON)
  const available = CATEGORY_ICON_KEYS.filter((option) => !takenIcons.has(option.key))
  const used = CATEGORY_ICON_KEYS.filter((option) => takenIcons.has(option.key))
  const sharedWith = takenIcons.get(icon)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!trimmed || unchanged) return
    setError(null)
    setSaving(true)
    try {
      await onSubmit(trimmed, icon)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.')
      setSaving(false)
    }
  }

  return (
    <Modal open onClose={onClose} title={title}>
      <form onSubmit={handleSubmit} className="form-stack">
        <label>
          Category name
          <input type="text" value={name} maxLength={60} data-autofocus placeholder="e.g. Pets" onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="field-group">
          <span className="field-label">Icon</span>
          {/* Available first; icons other categories use can still be picked (the two then look alike). */}
          <div className="icon-picker-groups" role="radiogroup" aria-label="Category icon">
            {[
              { label: 'Available', options: available },
              { label: 'Already used', options: used },
            ]
              .filter((group) => group.options.length > 0)
              .map((group) => (
                <div key={group.label} className="icon-picker-group">
                  <span className="icon-picker-heading">{group.label}</span>
                  <div className="icon-picker">
                    {group.options.map((option) => {
                      const usedBy = takenIcons.get(option.key)
                      const name = usedBy ? `${option.label}, used by ${usedBy.join(', ')}` : option.label
                      return (
                        <button
                          key={option.key}
                          type="button"
                          role="radio"
                          aria-checked={icon === option.key}
                          aria-label={name}
                          title={name}
                          className={`icon-picker-option${usedBy ? ' is-used' : ''}${icon === option.key ? ' is-selected' : ''}`}
                          onClick={() => setIcon(option.key)}
                        >
                          <CategoryIcon name={option.key} size={18} />
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}
          </div>
          {sharedWith && (
            <p className="field-hint">
              {sharedWith.join(', ')} {sharedWith.length === 1 ? 'already uses' : 'already use'} this icon, so they’ll look the same in your transactions.
            </p>
          )}
        </div>
        {error && <Alert variant="error">{error}</Alert>}
        <div className="sheet-actions">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={saving} disabled={!trimmed || unchanged}>
            {submitLabel}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

/** Delete prompt: archive (keeps it on past transactions) or remove (clears it from them for good). */
function DeleteCategoryModal({
  category,
  getUsage,
  onArchive,
  onRemove,
  onClose,
}: {
  category: Category
  getUsage: (id: string) => Promise<{ transactionCount: number }>
  onArchive: () => Promise<void>
  onRemove: () => Promise<void>
  onClose: () => void
}) {
  const [transactionCount, setTransactionCount] = useState<number | null>(null)
  const [busy, setBusy] = useState<'archive' | 'remove' | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    getUsage(category.id)
      .then((usage) => setTransactionCount(usage.transactionCount))
      .catch(() => setTransactionCount(null))
  }, [category.id, getUsage])

  const [choice, setChoice] = useState<'archive' | 'remove'>('archive')

  async function run(action: 'archive' | 'remove') {
    setError(null)
    setBusy(action)
    try {
      await (action === 'archive' ? onArchive() : onRemove())
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.')
      setBusy(null)
    }
  }

  const usedOn =
    transactionCount === null
      ? 'every transaction that has it'
      : transactionCount === 1
        ? '1 transaction'
        : `${transactionCount} transactions`

  return (
    <Modal open onClose={onClose} size="sm" title={`Remove “${category.name}”?`} description={transactionCount === null ? undefined : `Used by ${usedOn}.`}>
      <div className="option-list" role="radiogroup" aria-label="How to remove it">
        <button type="button" role="radio" aria-checked={choice === 'archive'} className={`option-card${choice === 'archive' ? ' is-selected' : ''}`} onClick={() => setChoice('archive')}>
          <span className="option-card-title">
            Archive <Badge variant="neutral">Recommended</Badge>
          </span>
          <span className="option-card-detail">Hide it from pickers. Transactions keep it, so your history and Insights don’t change.</span>
        </button>
        <button type="button" role="radio" aria-checked={choice === 'remove'} className={`option-card${choice === 'remove' ? ' is-selected' : ''}`} onClick={() => setChoice('remove')}>
          <span className="option-card-title">Delete permanently</span>
          <span className="option-card-detail">
            {transactionCount === 0 ? 'No transactions use it. This can’t be undone.' : `${usedOn.charAt(0).toUpperCase()}${usedOn.slice(1)} become Uncategorized. This can’t be undone.`}
          </span>
        </button>
      </div>
      {error && <Alert variant="error">{error}</Alert>}
      <div className="sheet-actions">
        <Button variant="secondary" onClick={onClose} disabled={busy !== null}>
          Cancel
        </Button>
        <Button variant={choice === 'remove' ? 'danger' : 'primary'} loading={busy !== null} onClick={() => run(choice)}>
          {choice === 'remove' ? 'Delete category' : 'Archive category'}
        </Button>
      </div>
    </Modal>
  )
}

/** Moves the item at `from` to `to`, returning a new array. */
function moveItem<T>(list: T[], from: number, to: number): T[] {
  const next = [...list]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

/** An in-progress drag: which row, where it started, and how far the pointer has moved. */
interface DragState {
  id: string
  fromIndex: number
  startY: number
  deltaY: number
  rowHeight: number
}

/**
 * The arrangeable category list. Drag a row by its grip (mouse or touch), or
 * focus the grip and use ↑/↓. Each change is saved straight away.
 */
function ArrangeableCategoryList({
  categories,
  onReorder,
  onRename,
  onDelete,
}: {
  categories: Category[]
  onReorder: (ids: string[]) => Promise<void>
  onRename: (category: Category) => void
  onDelete: (category: Category) => void
}) {
  const [drag, setDrag] = useState<DragState | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const [saveError, setSaveError] = useState<string | null>(null)
  const gripRefs = useRef(new Map<string, HTMLButtonElement>())

  const count = categories.length
  const targetIndex = drag ? Math.max(0, Math.min(count - 1, drag.fromIndex + Math.round(drag.deltaY / drag.rowHeight))) : null

  async function save(ids: string[], moved: Category, toIndex: number) {
    setSaveError(null)
    setAnnouncement(`${moved.name} moved to position ${toIndex + 1} of ${count}`)
    try {
      await onReorder(ids)
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Couldn’t save the new order')
    }
  }

  function handlePointerDown(e: PointerEvent<HTMLButtonElement>, index: number) {
    if (e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    const row = e.currentTarget.closest('li')
    setDrag({ id: categories[index].id, fromIndex: index, startY: e.clientY, deltaY: 0, rowHeight: row?.getBoundingClientRect().height || 44 })
  }

  function handlePointerMove(e: PointerEvent<HTMLButtonElement>) {
    if (!drag) return
    setDrag({ ...drag, deltaY: e.clientY - drag.startY })
  }

  function handlePointerUp() {
    if (!drag || targetIndex === null) return
    const { fromIndex } = drag
    setDrag(null)
    if (targetIndex === fromIndex) return
    const next = moveItem(categories, fromIndex, targetIndex)
    void save(next.map((c) => c.id), categories[fromIndex], targetIndex)
  }

  function handleKeyDown(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    const step = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
    const toIndex = index + step
    if (step === 0 || toIndex < 0 || toIndex >= count) return
    e.preventDefault()
    const moved = categories[index]
    const next = moveItem(categories, index, toIndex)
    void save(next.map((c) => c.id), moved, toIndex).then(() => gripRefs.current.get(moved.id)?.focus())
  }

  /** While dragging, the dragged row follows the pointer and the rows it passes slide out of its way. */
  function rowOffset(index: number): number {
    if (!drag || targetIndex === null) return 0
    if (index === drag.fromIndex) return drag.deltaY
    if (drag.fromIndex < targetIndex && index > drag.fromIndex && index <= targetIndex) return -drag.rowHeight
    if (drag.fromIndex > targetIndex && index < drag.fromIndex && index >= targetIndex) return drag.rowHeight
    return 0
  }

  return (
    <>
      {saveError && <Alert variant="error">{saveError}</Alert>}
      <ul className={`category-list${drag ? ' is-arranging' : ''}`}>
        {categories.map((category, index) => (
          <li
            key={category.id}
            className={`category-list-row${drag?.id === category.id ? ' is-dragging' : ''}`}
            style={{ transform: `translateY(${rowOffset(index)}px)` }}
          >
            <span className="category-list-name">
              <span className="category-list-icon">
                <CategoryIcon name={category.icon} size={16} />
              </span>
              {category.name}
            </span>
            <button
              type="button"
              ref={(el) => {
                if (el) gripRefs.current.set(category.id, el)
                else gripRefs.current.delete(category.id)
              }}
              className="icon-button icon-button--plain icon-button--small category-grip"
              aria-label={`Arrange ${category.name}, position ${index + 1} of ${count}. Use the up and down arrow keys to move it.`}
              title="Drag to arrange"
              onPointerDown={(e) => handlePointerDown(e, index)}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={() => setDrag(null)}
              onKeyDown={(e) => handleKeyDown(e, index)}
            >
              <GripIcon />
            </button>
            <IconButton variant="plain" size="small" label={`Rename ${category.name}`} title="Rename" icon={<PencilIcon />} onClick={() => onRename(category)} />
            <IconButton variant="danger" size="small" label={`Delete ${category.name}`} title="Delete" icon={<TrashIcon />} onClick={() => onDelete(category)} />
          </li>
        ))}
      </ul>
      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>
    </>
  )
}

type Dialog = { kind: 'add' } | { kind: 'rename'; category: Category } | { kind: 'delete'; category: Category } | null

export function CategoriesSection() {
  const { activeCategories, loading, error, createCategory, renameCategory, reorderCategories, archiveCategory, getCategoryUsage, removeCategory } = useCategories()
  const [dialog, setDialog] = useState<Dialog>(null)
  const close = () => setDialog(null)

  return (
    <Card
      title="Categories"
      description="Rename, reorder or remove categories. Drag a handle to set the order they appear in."
      action={
        <Button variant="tinted" onClick={() => setDialog({ kind: 'add' })}>
          Add category
        </Button>
      }
    >
      {error && <Alert variant="error">{error}</Alert>}
      {loading && <LoadingState label="Loading categories…" />}

      {!loading && (
        <ArrangeableCategoryList
          categories={activeCategories}
          onReorder={reorderCategories}
          onRename={(category) => setDialog({ kind: 'rename', category })}
          onDelete={(category) => setDialog({ kind: 'delete', category })}
        />
      )}

      {dialog?.kind === 'add' && (
        <CategoryNameModal
          title="Add category"
          submitLabel="Add"
          initialName=""
          initialIcon={null}
          takenIcons={iconUsage(activeCategories)}
          onSubmit={async (name, icon) => {
            await createCategory({ name, icon })
          }}
          onClose={close}
        />
      )}
      {dialog?.kind === 'rename' && (
        <CategoryNameModal
          title="Rename category"
          submitLabel="Save"
          initialName={dialog.category.name}
          initialIcon={dialog.category.icon}
          takenIcons={iconUsage(activeCategories, dialog.category.id)}
          onSubmit={async (name, icon) => {
            await renameCategory(dialog.category.id, name, icon)
          }}
          onClose={close}
        />
      )}
      {dialog?.kind === 'delete' && (
        <DeleteCategoryModal
          category={dialog.category}
          getUsage={getCategoryUsage}
          onArchive={async () => {
            await archiveCategory(dialog.category.id)
          }}
          onRemove={async () => {
            await removeCategory(dialog.category.id)
          }}
          onClose={close}
        />
      )}
    </Card>
  )
}
