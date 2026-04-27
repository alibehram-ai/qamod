'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'

const links = [
  { href: '/', label: 'Runs', exact: true },
  { href: '/workflows', label: 'Workflows' },
  { href: '/explore', label: 'Explorations' },
  { href: '/pr', label: 'PR Tests' },
]

export default function NavLinks() {
  const pathname = usePathname()

  return (
    <>
      {links.map(({ href, label, exact }) => {
        const active = exact ? pathname === href : pathname.startsWith(href)
        return (
          <Link
            key={href}
            href={href}
            className={cn(
              'text-sm transition-colors',
              active
                ? 'text-white font-medium'
                : 'text-gray-400 hover:text-white'
            )}
          >
            {label}
          </Link>
        )
      })}
    </>
  )
}
