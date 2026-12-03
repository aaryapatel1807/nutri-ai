import { Inter } from 'next/font/google'
import './globals.css'
import '../styles/performance.css'
import LayoutContent from './LayoutContent'

const inter = Inter({ subsets: ['latin'] })

export const metadata = {
  metadataBase: new URL('https://nutriai-frontend-three.vercel.app'),
  title: 'NutriAI — Your AI Health Coach',
  description: 'Log food, workouts, sleep and weight — and get targets that learn from your body. Free forever.',
  icons: { icon: '/favicon.svg' },
  openGraph: {
    title: 'NutriAI — Your AI Health Coach',
    description: 'Log food, workouts, sleep and weight — and get targets that learn from your body. Free forever.',
    url: 'https://nutriai-frontend-three.vercel.app',
    siteName: 'NutriAI',
    images: [{ url: '/images/workout-hero.jpg', width: 1920, height: 1280, alt: 'Athlete training' }],
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'NutriAI — Your AI Health Coach',
    description: 'Log food, workouts, sleep and weight — and get targets that learn from your body. Free forever.',
    images: ['/images/workout-hero.jpg'],
  },
}

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <link 
          rel="stylesheet" 
          href="https://api.fontshare.com/v2/css?f[]=clash-display@700,600&f[]=satoshi@400,500,700&display=swap"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,500;0,600;0,700;1,500&display=swap"
        />
        <script dangerouslySetInnerHTML={{ __html: `(function(){try{var t=localStorage.getItem('nutriai_theme');if(t==='dark'||t==='light')document.documentElement.dataset.theme=t;}catch(e){}})()` }} />
      </head>
      <body className={inter.className}>
        <div style={{ backgroundColor: 'var(--bg-primary)', minHeight: '100vh' }}>
          {/* Frosted-glass page backdrop: color wash + frost veil + grain + sheen */}
          <div className="frosted-backdrop" aria-hidden="true">
            <div className="frost-orb frost-orb-a" />
            <div className="frost-orb frost-orb-b" />
            <div className="frost-orb frost-orb-c" />
            <div className="frost-orb frost-orb-d" />
            <div className="frost-veil" />
            <div className="frost-grain" />
            <div className="frost-sheen" />
            <div className="frost-vignette" />
          </div>
          <LayoutContent>
            {children}
          </LayoutContent>
        </div>
      </body>
    </html>
  )
}
