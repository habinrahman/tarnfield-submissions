import { STEP } from '@/lib/labels'

/** Every icon is one line path, drawn here so the app needs no icon package. */
const PATHS = {
  mail: 'M3 5h14v10H3zM3 6l7 5 7-5',
  queue: 'M4 5h12M4 10h12M4 15h8',
  record: 'M5 3h7l3 3v11H5zM8 9h4M8 12h4',
  back: 'M12 4l-6 6 6 6',
  lock: 'M5 9h10v8H5zM7 9V6a3 3 0 016 0v3',
  doc: 'M5 3h7l3 3v11H5zM12 3v3h3',
  search: 'M9 4a5 5 0 100 10A5 5 0 009 4zM13 13l4 4',
  edit: 'M4 16l1-4 8-8 3 3-8 8zM11 6l3 3',
  plus: 'M10 4v12M4 10h12',
  minus: 'M4 10h12',
  ask: 'M7 7.5a3 3 0 115 2.2c-1.3.9-2 1.5-2 2.8M10 15.9v.1',
  quote: 'M4 10l4 4 8-8',
  decline: 'M5 5l10 10M15 5L5 15',
  refer: 'M10 16V4M5 9l5-5 5 5',
  clarify: 'M3 4h14v9H9l-4 3v-3H3z',
}
export type IconName = keyof typeof PATHS
export const Icon = ({ name }: { name: IconName }) => (
  <svg viewBox="0 0 20 20" className="icon" aria-hidden="true">
    <path d={PATHS[name]} />
  </svg>
)
/** A next step, always as colour, icon and words together. */
export const Chip = ({ step = '', label = STEP[step] }: { step?: string; label?: string }) => (
  <span className={`step ${step}`}>
    {step && <Icon name={step as IconName} />}
    {label}
  </span>
)
