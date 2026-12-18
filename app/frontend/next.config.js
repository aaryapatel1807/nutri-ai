module.exports = {
  images: {
    domains: ['via.placeholder.com', 'spoonacular.com', 'img.spoonacular.com', 'upload.wikimedia.org'],
  },
  // Turn 20 (P0-5) — dead URLs that 404'd live now redirect to the real
  // page instead of a blank 404: /signup + /register never existed (sign-in
  // lives on /login), /meals /meal-plans /recipes /settings are the wrong
  // plural/name for the real routes, and /certificates + /quizzes were
  // "coming soon" pages with nothing behind them. Temporary (307) so a
  // real page can take the URL back later without a cached 308 in the way.
  // Production-readiness: baseline security headers on every page.
  // No CSP yet — Google Identity Services, web fonts and inline styles
  // need a tested allowlist first; a guessed CSP would break sign-in.
  // camera=(self) keeps the barcode scanner working; mic/geo are unused.
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=()' },
      ],
    }]
  },
  async redirects() {
    return [
      { source: '/signup', destination: '/login', permanent: false },
      { source: '/register', destination: '/login', permanent: false },
      { source: '/meals', destination: '/meal-logger', permanent: false },
      { source: '/meal-plans', destination: '/meal-plan', permanent: false },
      { source: '/recipes', destination: '/recipe-maker', permanent: false },
      { source: '/settings', destination: '/profile', permanent: false },
      { source: '/certificates', destination: '/achievements', permanent: false },
      { source: '/quizzes', destination: '/dashboard', permanent: false },
    ]
  },
}
