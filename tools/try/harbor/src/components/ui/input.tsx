import type * as React from 'react'
import { cn } from '@/lib/utils'

export function Input({ className, ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      className={cn('h-9 w-64 rounded-md border bg-card px-3 text-sm placeholder:text-muted-foreground', className)}
      {...props}
    />
  )
}
