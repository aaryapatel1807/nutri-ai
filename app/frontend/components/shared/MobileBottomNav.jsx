'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { LayoutDashboard, UtensilsCrossed, Dumbbell, Brain, User } from 'lucide-react'

// Turn 15 — mobile bottom nav. Before this, small viewports only had the
// hamburger drawer (two taps for every destination). The five core
// destinations are now one tap away. Desktop is untouched: the CSS in
// globals.css (.mobile-bottom-nav) hides this above 768px and the sidebar
// stays the desktop nav. "Log Meal" lives in the sidebar and on the
// Meals page; the five slots here are the most-visited destinations.
// Coach points at /coach (Adaptive Coach, the Turn 13 coach surface).
const ITEMS = [
  { label: 'Dashboard', href: '/dashboard', Icon: LayoutDashboard },
  { label: 'Meals', href: '/meal-plan', Icon: UtensilsCrossed },
  { label: 'Workout', href: '/workout', Icon: Dumbbell },
  { label: 'Coach', href: '/coach', Icon: Brain },
  { label: 'Profile', href: '/profile', Icon: User },
]

export default function MobileBottomNav() {
  const pathname = usePathname()
  return (
    <nav className="mobile-bottom-nav" aria-label="Primary">
      {ITEMS.map(({ label, href, Icon }) => (
        <Link key={href} href={href} data-active={pathname === href} aria-current={pathname === href ? 'page' : undefined}>
          <Icon />
          {label}
        </Link>
      ))}
    </nav>
  )
}
