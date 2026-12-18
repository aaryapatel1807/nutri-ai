import axios from 'axios'

// ---------------------------------------------------------------------------
// Auth token storage — localStorage tradeoff (2026-10-01 audit note):
// a JWT in localStorage is stealable by any XSS. We accept this because the
// backend is serverless (no HttpOnly-cookie session infra) AND the chatbot
// XSS vector is now closed (formatMessage escapes before markdown). The
// access token lives only 1h and refresh tokens rotate server-side, so a
// stolen token's blast radius is bounded. Revisit with HttpOnly cookies if
// a stricter posture is ever needed.
// ---------------------------------------------------------------------------

const TOKEN_KEY = 'nutriai_token'
const REFRESH_KEY = 'nutriai_refresh'
const USER_KEY = 'nutriai_user'

// Create Axios instance
const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000',
  headers: {
    'Content-Type': 'application/json',
  },
})

function clearAuthStorage() {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(REFRESH_KEY)
  localStorage.removeItem(USER_KEY)
  // Clear all user-scoped chat history
  try {
    Object.keys(localStorage).forEach((key) => {
      if (key.startsWith('nutriai_chat_')) localStorage.removeItem(key)
    })
  } catch { /* private mode */ }
}

// Request interceptor - add auth token
api.interceptors.request.use(
  (config) => {
    try {
      const token = localStorage.getItem(TOKEN_KEY)
      if (token && token !== 'undefined' && token !== 'null' && token.length > 0) {
        config.headers.Authorization = `Bearer ${token}`
      }
    } catch (e) {
      console.error('LocalStorage read error:', e)
    }
    return config
  },
  (error) => Promise.reject(error)
)

// Single-flight refresh: concurrent 401s share one refresh call.
let refreshPromise = null
async function silentRefresh() {
  if (refreshPromise) return refreshPromise
  const stored = (() => { try { return localStorage.getItem(REFRESH_KEY) } catch { return null } })()
  if (!stored) return null
  refreshPromise = axios
    .post(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000'}/api/auth/refresh`, { refreshToken: stored })
    .then(({ data }) => {
      try {
        localStorage.setItem(TOKEN_KEY, data.token)
        localStorage.setItem(REFRESH_KEY, data.refreshToken)
      } catch { /* private mode */ }
      return data.token
    })
    .catch(() => null)
    .finally(() => { refreshPromise = null })
  return refreshPromise
}

// Response interceptor - try silent refresh on 401 before logging out
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config
    const isRefreshCall = original?.url?.includes('/api/auth/refresh')

    if (error.response?.status === 401 && !isRefreshCall && !original?._retry) {
      original._retry = true
      const newToken = await silentRefresh()
      if (newToken) {
        original.headers.Authorization = `Bearer ${newToken}`
        return api(original) // retry once with the fresh access token
      }
    }

    if (error.response?.status === 401) {
      // Production-readiness port of the trial slice-8 fix: a 401 with NO
      // stored token means the visitor was never signed in (Navbar calls
      // /api/stats + /api/meals/today on mount), so signed-out visits to
      // public pages (/forgot-password, /reset-password, /verify-email,
      // /help, /privacy, /terms) must not bounce home. Only redirect when
      // a session actually existed and expired.
      let hadSession = false
      try {
        hadSession = !!(localStorage.getItem(TOKEN_KEY) || localStorage.getItem(REFRESH_KEY))
      } catch { /* private mode */ }
      clearAuthStorage()
      if (typeof window !== 'undefined' && hadSession) {
        window.location.href = '/'
      }
    }
    return Promise.reject(error)
  }
)

// ─── Auth endpoints ───────────────────────────────────────────────────────────
export const auth = {
  register: (data) => api.post('/api/auth/register', data),
  login: (data) => api.post('/api/auth/login', data),
  // Google sign-in (Turn 23): the GIS button returns an ID token, which
  // the backend verifies server-side before minting our JWT pair.
  googleLogin: (idToken) => api.post('/api/auth/google', { idToken }),
  // Whether Google sign-in is configured + the public client ID for GIS.
  // The button hides itself when this reports enabled: false.
  googleConfig: () => api.get('/api/auth/google/config'),
  demoLogin: () => api.post('/api/auth/demo', {}),
  resetDemo: () => api.post('/api/auth/demo/reset', {}),
  // Turn 18 — load the sample week into a demo account, on demand only.
  seedDemo: () => api.post('/api/auth/demo/seed', {}),
  refresh: (refreshToken) => api.post('/api/auth/refresh', { refreshToken }),
  forgotPassword: (email) => api.post('/api/auth/forgot-password', { email }),
  resetPassword: (token, newPassword) => api.post('/api/auth/reset-password', { token, newPassword }),
  // Turn 14 — email verification (same Resend/Brevo mailer as reset).
  // requestVerificationEmail: authed resend; verifyEmail: public, the
  // token in the emailed link is the credential. Neither ever marks a
  // user verified on the client — only the backend does, on a valid token.
  requestVerificationEmail: () => api.post('/api/auth/verify-email', {}),
  verifyEmail: (token) => api.get(`/api/auth/verify-email?token=${encodeURIComponent(token)}`),
  getMe: () => api.get('/api/auth/me'),
  updateProfile: (data) => api.put('/api/auth/profile', data),
  deleteAccount: () => api.delete('/api/auth/account', { data: { confirmation: 'DELETE' } }),
  resetAllData: () => api.delete('/api/auth/account/data'),
  logout: async () => {
    // Turn 11: await the server-side revoke BEFORE clearing local state.
    // The old fire-and-forget version cleared storage and navigated away
    // immediately, so the revoke request was routinely cancelled by the
    // navigation and the refresh token stayed valid server-side. Local
    // cleanup still runs in `finally` — a failed network call must never
    // leave the user apparently signed in.
    try {
      const rt = localStorage.getItem(REFRESH_KEY)
      if (rt) {
        await api.post('/api/auth/logout', { refreshToken: rt })
      }
    } catch { /* revoke is best-effort; local logout must still happen */ }
    finally {
      clearAuthStorage()
    }
  },
  getCurrentUser: () => {
    try {
      const user = localStorage.getItem(USER_KEY)
      if (!user || user === 'undefined' || user === 'null' || user.length === 0) return null
      return JSON.parse(user)
    } catch (e) {
      localStorage.removeItem(USER_KEY)
      return null
    }
  },

  getToken: () => {
    try {
      const token = localStorage.getItem(TOKEN_KEY)
      if (!token || token === 'undefined' || token === 'null' || token.length === 0) return null
      return token
    } catch (e) {
      return null
    }
  },
}

// ─── Meals endpoints ──────────────────────────────────────────────────────────
// These match the actual backend routes:
//   GET  /api/meals         - all meals
//   GET  /api/meals/today   - today's meals + totals
//   GET  /api/meals/weekly  - last 7 days
//   POST /api/meals         - log meal
//   DELETE /api/meals/:id   - remove meal
export const meals = {
  getAll:   ()           => api.get('/api/meals'),
  getToday: ()           => api.get('/api/meals/today'),
  getWeekly: ()          => api.get('/api/meals/weekly'),
  // Turn 21 — idempotency: pass { idempotencyKey } and it is sent as the
  // Idempotency-Key header. The backend returns the original meal (200)
  // instead of creating a second row when the same key is delivered twice.
  // Callers generate one key per intended submission and reuse it only
  // when retrying that same submission — see lib/meal-sync.js.
  log:      (data, opts) => api.post('/api/meals', data, opts?.idempotencyKey
    ? { headers: { 'Idempotency-Key': opts.idempotencyKey } }
    : undefined),
  remove:   (id)         => api.delete(`/api/meals/${id}`),
  // Legacy aliases kept for backward compatibility
  getByDate:   (date)    => api.get(`/api/meals?date=${date}`),
  getHistory:  (days)    => api.get(`/api/meals/weekly`),
  update:      (id, data) => api.put(`/api/meals/${id}`, data),
}

// ─── Workouts endpoints ───────────────────────────────────────────────────────
export const workouts = {
  getAll:       ()           => api.get('/api/workouts'),
  getStats:     ()           => api.get('/api/workouts/stats'),
  log:          (data)       => api.post('/api/workouts', data),
  // Turn 13 — server-side personal records (best Epley 1RM per exercise).
  // localStorage stays only as an offline fallback; the server is the
  // shared copy, so phone and laptop agree.
  getPRs:       ()           => api.get('/api/workouts/prs'),
  savePR:       (data)       => api.post('/api/workouts/prs', data),
  // Legacy aliases
  getByDate:    (date)       => api.get('/api/workouts'),
  getHistory:   (days)       => api.get('/api/workouts'),
  update:       (id, data)   => api.put(`/api/workouts/${id}`, data),
  remove:       (id)         => api.delete(`/api/workouts/${id}`),
  markComplete: (id)         => api.post(`/api/workouts/${id}/complete`),
}

// ─── Weight endpoints ─────────────────────────────────────────────────────────
// POST /api/weight exists on the backend and updates the user's current
// weight too — but until Turn 4 no frontend code ever called it, so weight
// history was always [] and the coach could never learn a TDEE.
export const weight = {
  getAll:     ()       => api.get('/api/weight'),
  getLatest:  ()       => api.get('/api/weight/latest'),
  getHistory: ()       => api.get('/api/weight/history'),
  log:        (kg)     => api.post('/api/weight', { weight: kg }),
  // Turn 14 — edit a past entry (PATCH /api/weight/:id). The delete below
  // existed since Turn 4 but no UI ever called it; both are wired to the
  // profile weight-history list now.
  update:     (id, kg) => api.patch(`/api/weight/${id}`, { weight: kg }),
  remove:     (id)     => api.delete(`/api/weight/${id}`),
}

// ─── Badges endpoints ─────────────────────────────────────────────────────────
export const badges = {
  getAll:       () => api.get('/api/badges'),
  getXP:        () => api.get('/api/badges/xp'),
  // Legacy aliases
  getUserBadges: () => api.get('/api/badges'),
  check:        () => api.get('/api/badges/xp'),
}

// ─── Stats endpoints ──────────────────────────────────────────────────────────
export const stats = {
  get: () => api.get('/api/stats'),
}

// ─── ML Service endpoints (proxied through backend) ───────────────────────────
export const ml = {
  detect:   (formData) => api.post('/api/ml/detect-food', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  }),
  forecast: (data) => api.post('/api/ml/nutrition-forecast', data),
  recipe:   (data, config) => api.post('/api/ml/recipe-suggestions', data, config),
  chat:     (data) => api.post('/api/ml/chat', data),
}

// ─── Convenience helpers used across pages ────────────────────────────────────

// A demo account is any guest account minted by POST /api/auth/demo:
// demo+<random>@nutriai.app (new, private per guest) or the legacy shared
// demo@nutriai.app. Used to skip onboarding and to gate the demo reset.
export const isDemoUser = (u) => {
  if (!u) return false
  if (u.isDemo) return true
  const email = String(u.email || '')
  if (/^demo(\+[^@]*)?@nutriai\.app$/i.test(email)) return true
  return u.name === 'Demo Guest'
}

export const getCurrentUser = auth.getCurrentUser

export const logMeal = meals.log

export const deleteMeal = meals.remove

/** The user's LOCAL calendar day as YYYY-MM-DD (the backend's /today and
 * ?date= filters key on this, so frontend and backend agree on "today"). */
export const localDayString = (d = new Date()) => {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** Query fragment identifying the user's local day AND timezone offset, so
 * the backend converts the local day to the correct UTC range (a meal at
 * 01:00 IST is 19:30 UTC the previous day — a bare UTC-day filter drops it). */
export const localDayQuery = (d = new Date()) =>
  `date=${localDayString(d)}&tzOffset=${d.getTimezoneOffset()}`

/** Fetch today's nutrition from real API.
 * THROWS on failure — callers must show an error state, never render a
 * silent zero day (a backend outage used to look like an empty day). */
export const getTodayNutrition = async () => {
  // Add _t to bust browser cache (prevents 304 returning stale data)
  const res = await api.get(`/api/meals/today?${localDayQuery()}&_t=${Date.now()}`)
  const data = res.data
  // Handle both mock server (data.totals.calories) and real server (data.totalCalories)
  const calories = data.totalCalories ?? data.totals?.calories ?? 0
  const protein  = data.protein  ?? data.totals?.protein  ?? 0
  const carbs    = data.carbs    ?? data.totals?.carbs    ?? 0
  const fat      = data.fat      ?? data.totals?.fat      ?? 0
  return {
    calories:     Math.round(calories),
    protein:      Math.round(protein),
    carbs:        Math.round(carbs),
    fat:          Math.round(fat),
    // Turn 14 — no invented goal: null means "not onboarded yet", the
    // client renders "—". The old `|| 2000` silently showed a flat
    // 2,000 kcal goal for users who never set one.
    goalCalories: data.goalCalories ?? null,
    meals:        data.meals || [],
    grouped:      data.grouped || {},
  }
}

/** Fetch weekly nutrition from real API. THROWS on failure (see above). */
export const getWeeklyNutrition = async () => {
  const res = await api.get('/api/meals/weekly')
  return res.data
}

/** Fetch user XP and level from real API. THROWS on failure (see above). */
export const getUserXP = async () => {
  const res = await api.get('/api/badges/xp')
  return res.data
}

/** Fetch today's meals from real API */
export const getMeals = async () => {
  try {
    const res = await api.get(`/api/meals/today?${localDayQuery()}&_t=${Date.now()}`)
    return res.data.meals || []
  } catch (e) {
    console.error('getMeals error:', e.message)
    return []
  }
}

export default api
