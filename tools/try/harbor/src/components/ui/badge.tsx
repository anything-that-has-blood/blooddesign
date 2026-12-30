import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

const tones = {
  quiet: 'bg-muted text-muted-foreground',
  strong: 'bg-primary text-primary-foreground',
}

export function Badge({ tone = 'quiet', children }: { tone?: keyof typeof tones; children: ReactNode }) {
  return <span className={cn('inline-flex h-6 items-center rounded-full px-2.5 text-xs font-medium', tones[tone])}>{children}</span>
}
