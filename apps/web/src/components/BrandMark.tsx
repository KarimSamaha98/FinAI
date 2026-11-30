/**
 * The Frugal AI mark (a hand dropping a coin into a piggy bank), drawn from
 * src/assets/brand/frugal_logo.svg: same paths, cropped to the drawing.
 *
 * It's line art, so it renders inline rather than as an <img>: the stroke
 * keeps a fixed pixel weight at every size (the source's 9-unit stroke would
 * be under half a pixel at sidebar size), and it draws in the brand green,
 * which lifts to the lighter green in dark mode (--brand-text).
 */
const PATHS = [
  'M210.68,301.91c-10.39-10.38-21.78-19.12-36.47-22.38-7.79-1.9-26.25-3.6-22.71,9.18,3.03,9.32,6.36,18.41,9.32,27.76.69,2.22,1.3,4.76,0,6.86-.79,1.39-2.32,2.52-3.59,3.53-10.21,7.89-17.71,17.94-24.36,29.05-2.73,4.51-6.96,7.98-11.7,9.84-9.53,3.9-22.43.69-27.37,12.24-.71,1.65-.99,3.49-1.03,5.3-.05,8.29-.17,16.56-.01,24.86.04,3.23.32,6.72,1.27,9.8,1.99,6.64,6.44,11.2,12.99,13.7,3.45,1.36,7.12,1.29,10.75,1.73,8.77,1.04,15.76,5.67,20.85,12.85,7.49,10.42,16.73,19.5,27.79,25.97,4.4,2.92,11.08,4.55,14.03,9.3,1.58,2.34,2.23,5.34,2.75,8.11,1.94,9.87,4.35,19.62,6.78,29.4,1.33,4.89,5.35,8.81,10.18,10.29,8.1,1.56,16.72.33,24.97.7,20.23.83,16.99-18.19,25.38-30.07,2.04-1.57,5.11-.74,7.72-.71,11.57.9,23.06,1.65,34.63,1.23,8.36-.15,16.67-.43,25-1.71,2.68-.5,5.71-.37,7.14,2.21,4.3,7.18,3.41,16.28,8.39,23.02,4.75,6.69,13.39,6.29,20.71,5.94,6.27-.33,12.75.91,18.88-.71,5.1-1.61,9.37-5.67,10.92-10.79,1.66-5.29,3.39-10.62,5.18-15.9,2.05-6.07,4.09-12.14,6.01-18.26,3.3-10.7,9.55-19.82,15.27-29.37,4.67-8.05,8.36-16.59,10.87-25.55.83-2.98,5.13-19.44,5.13-22.58',
  'M467.23,70c-3.7-.54-7,.66-9.97,2.51-4.76,2.89-9.33,5.74-14.07,8.51-2.83,1.67-4.52,4.79-7.48,5.78-7.65,1.9-14.06,6.8-21.47,9.4-10.36,4.22-21.38,6.06-32.5,6.82-10.13.44-20.17,1.66-30.27,2.2-14.86-.54-29.41,3.41-41.06,12.76-9.93,8.14-17.9,18.69-26.87,27.83-7.57,8.91-16.44,16.7-22.01,27.26-5.34,9.77-4.58,21.09-2.39,31.64.98,5.5,1.73,11.67,2.87,17,1.28,5.14,2.85,10.61,4.29,15.69',
  'M289.07,232.13c-5.97-2.45-11.89-.49-17.48,2.14-12.11,5.69-20.43,18.39-20.61,31.89-.49,27.97,29.87,45.48,54.26,33.33,15.41-7.32,27.35-29.72,16.79-45.39',
  'M297.09,220.55c3.82-.69,7.07-2.59,10.07-4.92,12.32-9.5,25.85-17.25,38.45-26.34,4.72-3.27,8.7-8.34,8.6-14.26.28-6.77-5.34-12.66-11.75-14.44-8.73-2.82-16.45-.15-23.44,5.07-7.83,5.95-14.43,13.18-21.26,20.23-2.22,2.25-3.83,5.06-4.4,8.18-1.08,6.07-.22,12.3.15,18.39.2,2.95,1.28,5.87,3.29,8.08',
  'M507.32,156.71c-10.19.33-19.98,5.13-30.17,4.38-.95,0-1.82.3-2.62.81-4.67,3.2-10.14,5.21-14.54,8.87-12.4,10.44-22.01,24.1-35.88,32.86-12.04,8.28-26.23,11.72-40.26,14.56-9.46,2.45-18.29,6.2-26.74,10.82-7.44,4-14.4,8.87-21.38,13.62-4.16,2.91-9.02,5.31-12.28,9.11-.97,1.25-2.26,2.17-3.81,2.54-3.82,1-7.46,3.22-11.18,3.92-10.7,2.16-20.86-7.97-19.35-19.05.06-7.09,1.6-14.79,7.67-18.31',
  'M337.77,288.55c.22,1.9-.74,4.83,1.07,6.07,3.92,1.49,8.13,2.42,12.02,3.97,27.23,9.71,51.62,29.32,64.09,55.95,8.03,15.13,12.73,33.71,11.4,52.22',
  'M437.54,86.93c11.87,21.46,23.14,43.23,34.89,64.76,1.54,2.8,2.6,5.8,3.41,8.89',
  'M242.15,293.6c-10.72,1.1-20.67,5.71-31.18,7.72',
  'M221.37,251.43c-14.1-3.15-29.38-6.14-30.59-6.24',
  'M205.72,209.44c3.62,3.74,18.59,17.16,22.54,20.53',
]

interface BrandMarkProps {
  /** Rendered width and height in px. */
  size?: number
  className?: string
}

/**
 * Stroke weight for a given size: about 1/14 of the size when small (2.5px
 * at the sidebar's 36px, so the line art holds its own next to bold type),
 * closer to the drawing's own proportion when large.
 */
function strokeFor(size: number): number {
  return Math.max(1.5, Math.min(size / 14, 1.75 + size * 0.02))
}

export function BrandMark({ size = 28, className }: BrandMarkProps) {
  const stroke = strokeFor(size)
  return (
    <svg
      className={['brand-mark', className].filter(Boolean).join(' ')}
      width={size}
      height={size}
      viewBox="54 54 492 492"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS.map((d) => (
        <path key={d.slice(0, 16)} d={d} strokeWidth={stroke} vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  )
}

interface BrandLockupProps {
  /** sm: sidebar and phone top bar (36px mark). md: log in / sign up (44px mark). */
  size?: 'sm' | 'md'
  className?: string
}

const LOCKUP_MARK = { sm: 36, md: 44 } as const

/**
 * The logo: mark + "Frugal AI" set in Figtree bold, both in the brand green
 * (lighter in dark mode), so they read as one unit at the same visual weight.
 * The name is live text (crisp at any zoom, translatable, selectable).
 */
export function BrandLockup({ size = 'sm', className }: BrandLockupProps) {
  return (
    <span className={['brand-lockup', `brand-lockup--${size}`, className].filter(Boolean).join(' ')}>
      <BrandMark size={LOCKUP_MARK[size]} />
      <span className="brand-lockup-name">Frugal AI</span>
    </span>
  )
}
