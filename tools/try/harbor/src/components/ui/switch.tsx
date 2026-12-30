import { cn } from '@/lib/utils'

export function Switch({ checked, onChange }: { checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cn('flex h-6 w-10 items-center rounded-full p-0.5', checked ? 'justify-end bg-primary' : 'bg-muted')}
    >
      <span className="size-5 rounded-full bg-white shadow-sm" />
    </button>
  )
}
