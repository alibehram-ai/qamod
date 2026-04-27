import type { Metadata } from 'next'
import { Geist } from 'next/font/google'
import './globals.css'
import Link from 'next/link'
import NavLinks from './NavLinks'

const geist = Geist({ subsets: ['latin'] })

export const metadata: Metadata = {
  title: 'OPG QA Portal',
  description: 'AI-powered QA automation for OPG frontends',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${geist.className} bg-gray-950 text-gray-100 min-h-screen`}>
        <nav className="border-b border-gray-800 px-6 py-4 flex items-center gap-8">
          <span className="font-bold text-white text-lg tracking-tight">
             QA<span className="text-violet-400">MOD</span>
          </span>
          <NavLinks />
          <Link href="/workflows/new" className="ml-auto text-sm bg-violet-600 hover:bg-violet-500 text-white px-4 py-1.5 rounded-md transition-colors">
            + New
          </Link>
        </nav>
        <main className="max-w-7xl mx-auto px-6 py-8">{children}</main>
      </body>
    </html>
  )
}
