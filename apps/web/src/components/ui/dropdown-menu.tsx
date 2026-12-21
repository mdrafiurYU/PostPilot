'use client'

import { cloneElement, useEffect, useRef, useState } from 'react'
import type {
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  ReactElement,
  ReactNode,
} from 'react'
import Link from 'next/link'
import { cn } from '@/lib/utils'

interface TriggerProps {
  onClick?: (event: ReactMouseEvent) => void
  'aria-haspopup'?: 'menu'
  'aria-expanded'?: boolean
}

interface DropdownMenuProps {
  trigger: ReactElement<TriggerProps>
  children: ReactNode
  align?: 'start' | 'end'
  className?: string
}

export function DropdownMenu({ trigger, children, align = 'end', className }: DropdownMenuProps) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return

    function handlePointerDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false)
        containerRef.current?.querySelector<HTMLElement>('[aria-haspopup="menu"]')?.focus()
      }
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  function handleMenuKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()

    const items = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    )
    if (items.length === 0) return

    const index = items.indexOf(document.activeElement as HTMLElement)
    let next = 0
    if (event.key === 'ArrowDown') next = index < items.length - 1 ? index + 1 : 0
    if (event.key === 'ArrowUp') next = index > 0 ? index - 1 : items.length - 1
    if (event.key === 'End') next = items.length - 1
    items[next]?.focus()
  }

  const triggerElement = cloneElement(trigger, {
    onClick: (event: ReactMouseEvent) => {
      trigger.props.onClick?.(event)
      setOpen((value) => !value)
    },
    'aria-haspopup': 'menu',
    'aria-expanded': open,
  })

  return (
    <div ref={containerRef} className="relative">
      {triggerElement}
      {open && (
        <div
          role="menu"
          onKeyDown={handleMenuKeyDown}
          onClick={() => setOpen(false)}
          className={cn(
            'absolute z-50 mt-2 min-w-56 rounded-lg border border-gray-200 bg-white p-1 shadow-lg',
            align === 'end' ? 'right-0' : 'left-0',
            className,
          )}
        >
          {children}
        </div>
      )}
    </div>
  )
}

export function DropdownMenuLabel({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('px-3 py-2', className)} {...props} />
}

export function DropdownMenuItem({
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      role="menuitem"
      className={cn(
        'flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-gray-700 transition-colors hover:bg-gray-100 focus-visible:bg-gray-100 focus-visible:outline-none',
        className,
      )}
      {...props}
    />
  )
}

export function DropdownMenuLink({
  href,
  className,
  children,
  ...props
}: { href: string } & Omit<React.ComponentPropsWithoutRef<typeof Link>, 'href'>) {
  return (
    <Link
      href={href}
      role="menuitem"
      className={cn(
        'flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-gray-700 transition-colors hover:bg-gray-100 focus-visible:bg-gray-100 focus-visible:outline-none',
        className,
      )}
      {...props}
    >
      {children}
    </Link>
  )
}

export function DropdownMenuSeparator() {
  return <div className="my-1 h-px bg-gray-100" role="separator" />
}
