import { CheckIcon } from './icons'

interface StepperProps {
  steps: string[]
  /** Index of the current step. Earlier steps show as done. */
  current: number
  'aria-label'?: string
}

/**
 * Progress through a multi-step flow: numbered steps joined by a line, done
 * steps checked, the current one emphasised. Read as an ordered list.
 */
export function Stepper({ steps, current, 'aria-label': ariaLabel = 'Progress' }: StepperProps) {
  return (
    <ol className="stepper" aria-label={ariaLabel}>
      {steps.map((label, index) => {
        const state = index < current ? 'done' : index === current ? 'current' : 'upcoming'
        return (
          <li key={label} className={`stepper-step is-${state}`} aria-current={state === 'current' ? 'step' : undefined}>
            <span className="stepper-marker" aria-hidden="true">
              {state === 'done' ? <CheckIcon /> : index + 1}
            </span>
            <span className="stepper-label">
              {label}
              {state === 'done' && <span className="visually-hidden"> (done)</span>}
            </span>
          </li>
        )
      })}
    </ol>
  )
}
