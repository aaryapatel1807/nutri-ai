'use client'
import { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import {
  Camera, Dumbbell, Flame, Eye, EyeOff, Mail, Lock, User, Sun, Moon,
} from 'lucide-react'
import { auth } from '../lib/api'
import GoogleSignIn from '../components/shared/GoogleSignIn'
import { useTheme } from '../components/shared/ThemeContext'
import Wordmark from '../components/shared/Wordmark'

/* ═══════════════════════════════════════════════════════════════════
   NutriAI — cinematic 3D storytelling landing.
   Theme-aware: charcoal cinematic in dark mode, warm paper in light
   mode — the root, glass and inputs resolve through the theme tokens,
   so Light Mode is light everywhere, not just in the sign-in card.
   Electric blue rationed (CTAs, rings, key numerals only).
   Reduced-motion: static composed states, no scroll-driven animation.
   ═══════════════════════════════════════════════════════════════════ */

/* Turn 15: the landing's coral accents now resolve through the shared token
   --pop-coral (globals.css) via color-mix, and CTAs already used
   --brand-gradient, so landing and app can never drift apart again.
   Turn 25: the landing is theme-aware like every other page — light by
   default (the app's --bg-primary/--text-primary tokens), charcoal
   (#141210 ≈ app dark surface) only under html[data-theme="dark"]. Before
   this, .nl-root was hardcoded charcoal, so in Light Mode only the
   sign-in card went white while the rest of the landing stayed black. */
const CHARCOAL = '#141210'
const CREAM = '#F5EFE4'
const HAIRLINE = 'color-mix(in srgb, var(--pop-coral) 12%, transparent)' // tint of --pop-coral

const LANDING_CSS = `
.nl-root { background:var(--bg-primary); color:var(--text-primary); font-family:'Satoshi',sans-serif; overflow-x:clip; }
html[data-theme="dark"] .nl-root { background:${CHARCOAL}; color:${CREAM}; }
.nl-root ::selection { background:color-mix(in srgb, var(--pop-coral) 35%, transparent); color:#141210; }
.nl-campaign { font-family:'Clash Display',sans-serif; font-weight:700; text-transform:uppercase; line-height:.92; letter-spacing:-.015em; }
.nl-squeeze { display:inline-block; transform:scaleX(.84); transform-origin:left center; }
@media (max-width:768px){ .nl-squeeze { transform-origin:center; } }
.nl-tnum { font-variant-numeric:tabular-nums; }
.nl-kicker { font-size:11px; font-weight:600; text-transform:uppercase; letter-spacing:.14em; }
.nl-hairline { border:1px solid ${HAIRLINE}; }
.nl-hairline-t { border-top:1px solid ${HAIRLINE}; }
.nl-cta { background:var(--brand-gradient); color:#FFFFFF; font-weight:800; border:none; border-radius:14px; cursor:pointer; transition:transform .15s ease, box-shadow .2s ease; box-shadow:0 0 0 color-mix(in srgb, var(--pop-coral) 0%, transparent); white-space:nowrap; }
.nl-cta:hover { box-shadow:0 0 32px color-mix(in srgb, var(--pop-coral) 35%, transparent); }
.nl-cta:active { transform:scale(.97); }
.nl-cta:disabled { opacity:.6; cursor:wait; }
.nl-input { width:100%; background:var(--input-bg); border:1px solid var(--input-border); border-radius:12px; padding:13px 16px; color:var(--text-primary); font-size:.95rem; outline:none; box-sizing:border-box; transition:border-color .15s ease; }
.nl-input::placeholder { color:var(--text-muted); }
html[data-theme="dark"] .nl-input { background:rgba(255,255,255,.05); border:1px solid rgba(255,255,255,.12); color:${CREAM}; }
html[data-theme="dark"] .nl-input::placeholder { color:#6B6560; }
.nl-input:focus { border-color:color-mix(in srgb, var(--pop-coral) 55%, transparent); }
.nl-input:disabled { opacity:.6; }
.nl-glass { background:linear-gradient(160deg, rgba(255,255,255,.88), rgba(255,255,255,.72)); backdrop-filter:blur(14px) saturate(1.25); -webkit-backdrop-filter:blur(14px) saturate(1.25); border:1px solid rgba(28,25,23,.1); box-shadow:inset 0 1px 0 rgba(255,255,255,.9), 0 18px 44px rgba(146,110,70,.14); }
html[data-theme="dark"] .nl-glass { background:linear-gradient(160deg, rgba(34,29,24,.94), rgba(24,20,17,.9)); border:1px solid rgba(255,255,255,.16); box-shadow:inset 0 1px 0 rgba(255,255,255,.09), 0 18px 44px rgba(20,14,10,.38); }
@keyframes nl-scan { 0%{top:8%} 50%{top:88%} 100%{top:8%} }
@keyframes nl-floaty { 0%,100%{transform:translateY(0)} 50%{transform:translateY(-12px)} }
@keyframes nl-cue { 0%,100%{transform:translateY(0);opacity:.9} 50%{transform:translateY(10px);opacity:.4} }
@keyframes nl-pulse-glow { 0%,100%{opacity:.5} 50%{opacity:1} }
.nl-scanline { animation:nl-scan 3.2s ease-in-out infinite; }
.nl-floaty { animation:nl-floaty 7s ease-in-out infinite; }
.nl-cue { animation:nl-cue 1.8s ease-in-out infinite; }
.nl-pulse-glow { animation:nl-pulse-glow 2.6s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) {
  .nl-scanline, .nl-floaty, .nl-cue, .nl-pulse-glow { animation:none !important; }
}
/* ── Auth section theme variables: dark default; light via prefers-color-scheme or [data-theme] ── */
.nl-auth {
  --auth-section-bg:#0C0B09 url('/images/bg-nebula.jpg') center / cover no-repeat;
  --auth-overlay:radial-gradient(ellipse 95% 95% at 50% 50%, transparent 52%, rgba(4,3,2,.6) 100%);
  --auth-card-bg:rgba(20,15,15,0.6);
  --auth-card-filter:blur(20px) saturate(1.25);
  --auth-card-border:1px solid rgba(255,160,110,0.35);
  --auth-card-shadow:0 0 90px rgba(255,120,60,.14), 0 24px 60px rgba(0,0,0,.45), inset 0 1px 0 rgba(255,255,255,.08);
  --auth-inner-border:1px solid rgba(255,160,110,.16);
  --auth-badge-bg:rgba(255,255,255,.06);
  --auth-badge-border:1px solid rgba(255,180,120,.45);
  --auth-badge-shadow:0 0 24px rgba(255,140,80,.25), inset 0 1px 0 rgba(255,255,255,.12);
  --auth-heading:#FFFFFF;
  --auth-sub:#A8A29E;
  --auth-input-bg:rgba(255,255,255,.06);
  --auth-input-border:1px solid rgba(255,255,255,.12);
  --auth-input-shadow:none;
  --auth-input-color:#FFF7ED;
  --auth-input-icon:#8A847E;
  --auth-input-placeholder:#6B6560;
  --auth-input-focus-border:color-mix(in srgb, var(--pop-coral) 55%, transparent);
  --auth-input-focus-ring:0 0 0 4px color-mix(in srgb, var(--pop-coral) 15%, transparent);
  --auth-input-focus-bg:rgba(255,255,255,.09);
  --auth-btn-shadow:0 8px 28px rgba(255,95,109,.35), inset 0 1px 0 rgba(255,255,255,.25);
  --auth-link:#FF7A45;
  --auth-error-bg:rgba(239,68,68,.1);
  --auth-error-border:1px solid rgba(239,68,68,.35);
  --auth-error-color:#F87171;
  --auth-show-bg:rgba(18,14,14,.85);
  --auth-show-filter:blur(8px);
  --auth-show-border:1px solid rgba(255,160,110,.20);
  --auth-show-shadow:0 24px 50px rgba(0,0,0,.45), inset 0 1px 0 rgba(255,255,255,.06);
  --auth-ink:#FFFFFF;
  --auth-kicker:#D9A08A;
  --auth-kcal:#FF8A3C;
  --auth-macro-label:#A8A29E;
  --auth-track:rgba(255,255,255,.12);
  --auth-logged:#4ADE80;
  --auth-sets:#A8A29E;
  --auth-flame:#FF8A3C;
  --auth-quote:#D8D2CA;
  --auth-cite:#8A847E;
}
@media (prefers-color-scheme: light) {
  .nl-auth {
    --auth-section-bg:#F7F2E9 url('/images/bg-light.jpg') center / cover no-repeat;
    --auth-overlay:radial-gradient(ellipse 75% 65% at 50% 45%, rgba(255,255,255,.55) 0%, rgba(255,255,255,0) 70%);
    --auth-card-bg:rgba(255,255,255,0.65);
    --auth-card-filter:blur(20px) saturate(1.2);
    --auth-card-border:1px solid rgba(255,140,90,0.45);
    --auth-card-shadow:0 20px 60px rgba(200,110,80,0.18), inset 0 1px 0 rgba(255,255,255,.7);
    --auth-inner-border:1px solid rgba(255,140,90,0.30);
    --auth-badge-bg:#FFFFFF;
    --auth-badge-border:1px solid rgba(255,140,90,.4);
    --auth-badge-shadow:0 6px 16px rgba(200,110,80,.15);
    --auth-heading:#1F1A1A;
    --auth-sub:#5A4E4A;
    --auth-input-bg:#FFFFFF;
    --auth-input-border:1.5px solid rgba(120,80,60,0.25);
    --auth-input-shadow:0 2px 6px rgba(120,80,60,0.08);
    --auth-input-color:#1F1A1A;
    --auth-input-icon:#8A7C77;
    --auth-input-placeholder:#8A7C77;
    --auth-input-focus-border:#FF7A45;
    --auth-input-focus-ring:0 0 0 4px rgba(255,122,69,0.18);
    --auth-input-focus-bg:#FFFFFF;
    --auth-btn-shadow:0 8px 24px rgba(255,110,90,0.35), inset 0 1px 0 rgba(255,255,255,.25);
    --auth-link:#D14D1A;
    --auth-error-bg:rgba(239,68,68,.07);
    --auth-error-border:1px solid rgba(239,68,68,.3);
    --auth-error-color:#DC2626;
    --auth-show-bg:rgba(255,255,255,0.78);
    --auth-show-filter:blur(14px) saturate(1.2);
    --auth-show-border:1px solid rgba(255,140,90,0.35);
    --auth-show-shadow:0 20px 60px rgba(200,110,80,0.18), inset 0 1px 0 rgba(255,255,255,.7);
    --auth-ink:#1F1A1A;
    --auth-kicker:#F26B2E;
    --auth-kcal:#D9531F;
    --auth-macro-label:#6B5F5A;
    --auth-track:rgba(0,0,0,0.08);
    --auth-logged:#1E9E5A;
    --auth-sets:#6B5F5A;
    --auth-flame:#F26B2E;
    --auth-quote:#3A302D;
    --auth-cite:#8A7C77;
  }
}
html[data-theme="light"] .nl-auth {
  --auth-section-bg:#F7F2E9 url('/images/bg-light.jpg') center / cover no-repeat;
  --auth-overlay:radial-gradient(ellipse 75% 65% at 50% 45%, rgba(255,255,255,.55) 0%, rgba(255,255,255,0) 70%);
  --auth-card-bg:rgba(255,255,255,0.65);
  --auth-card-filter:blur(20px) saturate(1.2);
  --auth-card-border:1px solid rgba(255,140,90,0.45);
  --auth-card-shadow:0 20px 60px rgba(200,110,80,0.18), inset 0 1px 0 rgba(255,255,255,.7);
  --auth-inner-border:1px solid rgba(255,140,90,0.30);
  --auth-badge-bg:#FFFFFF;
  --auth-badge-border:1px solid rgba(255,140,90,.4);
  --auth-badge-shadow:0 6px 16px rgba(200,110,80,.15);
  --auth-heading:#1F1A1A;
  --auth-sub:#5A4E4A;
  --auth-input-bg:#FFFFFF;
  --auth-input-border:1.5px solid rgba(120,80,60,0.25);
  --auth-input-shadow:0 2px 6px rgba(120,80,60,0.08);
  --auth-input-color:#1F1A1A;
  --auth-input-icon:#8A7C77;
  --auth-input-placeholder:#8A7C77;
  --auth-input-focus-border:#FF7A45;
  --auth-input-focus-ring:0 0 0 4px rgba(255,122,69,0.18);
  --auth-input-focus-bg:#FFFFFF;
  --auth-btn-shadow:0 8px 24px rgba(255,110,90,0.35), inset 0 1px 0 rgba(255,255,255,.25);
  --auth-link:#D14D1A;
  --auth-error-bg:rgba(239,68,68,.07);
  --auth-error-border:1px solid rgba(239,68,68,.3);
  --auth-error-color:#DC2626;
  --auth-show-bg:rgba(255,255,255,0.78);
  --auth-show-filter:blur(14px) saturate(1.2);
  --auth-show-border:1px solid rgba(255,140,90,0.35);
  --auth-show-shadow:0 20px 60px rgba(200,110,80,0.18), inset 0 1px 0 rgba(255,255,255,.7);
  --auth-ink:#1F1A1A;
  --auth-kicker:#F26B2E;
  --auth-kcal:#D9531F;
  --auth-macro-label:#6B5F5A;
  --auth-track:rgba(0,0,0,0.08);
  --auth-logged:#1E9E5A;
  --auth-sets:#6B5F5A;
  --auth-flame:#F26B2E;
  --auth-quote:#3A302D;
  --auth-cite:#8A7C77;
}
html[data-theme="dark"] .nl-auth {
  --auth-section-bg:#0C0B09 url('/images/bg-nebula.jpg') center / cover no-repeat;
  --auth-overlay:radial-gradient(ellipse 95% 95% at 50% 50%, transparent 52%, rgba(4,3,2,.6) 100%);
  --auth-card-bg:rgba(20,15,15,0.6);
  --auth-card-filter:blur(20px) saturate(1.25);
  --auth-card-border:1px solid rgba(255,160,110,0.35);
  --auth-card-shadow:0 0 90px rgba(255,120,60,.14), 0 24px 60px rgba(0,0,0,.45), inset 0 1px 0 rgba(255,255,255,.08);
  --auth-inner-border:1px solid rgba(255,160,110,.16);
  --auth-badge-bg:rgba(255,255,255,.06);
  --auth-badge-border:1px solid rgba(255,180,120,.45);
  --auth-badge-shadow:0 0 24px rgba(255,140,80,.25), inset 0 1px 0 rgba(255,255,255,.12);
  --auth-heading:#FFFFFF;
  --auth-sub:#A8A29E;
  --auth-input-bg:rgba(255,255,255,.06);
  --auth-input-border:1px solid rgba(255,255,255,.12);
  --auth-input-shadow:none;
  --auth-input-color:#FFF7ED;
  --auth-input-icon:#8A847E;
  --auth-input-placeholder:#6B6560;
  --auth-input-focus-border:color-mix(in srgb, var(--pop-coral) 55%, transparent);
  --auth-input-focus-ring:0 0 0 4px color-mix(in srgb, var(--pop-coral) 15%, transparent);
  --auth-input-focus-bg:rgba(255,255,255,.09);
  --auth-btn-shadow:0 8px 28px rgba(255,95,109,.35), inset 0 1px 0 rgba(255,255,255,.25);
  --auth-link:#FF7A45;
  --auth-error-bg:rgba(239,68,68,.1);
  --auth-error-border:1px solid rgba(239,68,68,.35);
  --auth-error-color:#F87171;
  --auth-show-bg:rgba(18,14,14,.85);
  --auth-show-filter:blur(8px);
  --auth-show-border:1px solid rgba(255,160,110,.20);
  --auth-show-shadow:0 24px 50px rgba(0,0,0,.45), inset 0 1px 0 rgba(255,255,255,.06);
  --auth-ink:#FFFFFF;
  --auth-kicker:#D9A08A;
  --auth-kcal:#FF8A3C;
  --auth-macro-label:#A8A29E;
  --auth-track:rgba(255,255,255,.12);
  --auth-logged:#4ADE80;
  --auth-sets:#A8A29E;
  --auth-flame:#FF8A3C;
  --auth-quote:#D8D2CA;
  --auth-cite:#8A847E;
}
.nl-authinput {
  width:100%; height:56px; padding:0 16px 0 50px; border-radius:14px;
  border:var(--auth-input-border); background:var(--auth-input-bg); box-shadow:var(--auth-input-shadow);
  color:var(--auth-input-color); font-size:.95rem; outline:none; box-sizing:border-box;
  transition:border-color .15s ease, background .15s ease, box-shadow .15s ease;
}
.nl-authinput::placeholder { color:var(--auth-input-placeholder); }
.nl-authinput:focus {
  border-color:var(--auth-input-focus-border);
  box-shadow:var(--auth-input-focus-ring), var(--auth-input-shadow);
  background:var(--auth-input-focus-bg);
}
.nl-authinput-pw { padding-right:50px; }
.nl-authicon { position:absolute; left:16px; top:50%; transform:translateY(-50%); color:var(--auth-input-icon); pointer-events:none; display:flex; }
.nl-autheye { position:absolute; right:10px; top:50%; transform:translateY(-50%); background:none; border:none; cursor:pointer; color:var(--auth-input-icon); display:flex; padding:6px; }
.nl-authtitle { white-space:nowrap; }
.nl-authsub { white-space:nowrap; }
@keyframes nl-blink { 0%,100% { opacity:1; } 50% { opacity:0; } }
.nl-cursorblink { display:inline-block; width:2px; height:1.05em; background:#FF8A3C; margin-left:7px; vertical-align:-0.16em; animation:nl-blink 1.1s steps(2,jump-none) infinite; }
@media (max-width:960px) {
  .nl-auth-grid { flex-direction:column !important; gap:44px !important; align-items:center !important; }
  .nl-auth-left { width:100% !important; max-width:560px !important; }
  .nl-auth-right { width:100% !important; max-width:420px !important; align-self:center !important; }
  .nl-auth-deco { display:none !important; }
}
@media (max-width:640px) {
  .nl-authtitle { white-space:normal !important; font-size:1.4rem !important; }
  .nl-authsub { white-space:normal !important; }
}
@media (max-width:768px) {
  .nl-hero-copy-inner { max-width:none !important; }
  .nl-visual { width:100% !important; top:auto !important; bottom:0 !important; height:64% !important; }
  .nl-fcard-a { left:4% !important; right:auto !important; top:24% !important; bottom:auto !important; width:168px !important; padding:14px !important; }
  .nl-fcard-b { right:4% !important; bottom:2% !important; top:auto !important; width:165px !important; opacity:.94; }
  .nl-cue-wrap { left:18px !important; right:auto !important; bottom:18px !important; transform:none !important; }
}
`

/* ── Slim nav ─────────────────────────────────────────────── */
function useTypewriter(text, speed = 42) {
  const [out, setOut] = useState('')
  useEffect(() => {
    setOut('')
    let i = 0
    const id = setInterval(() => {
      i += 1
      setOut(text.slice(0, i))
      if (i >= text.length) clearInterval(id)
    }, speed)
    return () => clearInterval(id)
  }, [text])
  return out
}

const AUTH_QUOTES = {
  login: { text: 'Welcome back. Your streak missed you.', author: 'NutriAI' },
  signup: { text: 'Small logs, logged daily, beat perfect plans.', author: 'NutriAI' },
}

const SHOWCARD = {
  background: 'var(--auth-show-bg)',
  backdropFilter: 'var(--auth-show-filter)', WebkitBackdropFilter: 'var(--auth-show-filter)',
  border: 'var(--auth-show-border)',
  borderRadius: 24,
  boxShadow: 'var(--auth-show-shadow)',
  padding: '28px 30px',
  width: '100%', boxSizing: 'border-box',
}

function AuthScanCard() {
  return (
    <div style={SHOWCARD}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 14 }}>
        <Camera size={16} color="var(--auth-kicker)" />
        <span style={{ fontSize: '.72rem', fontWeight: 700, letterSpacing: '.2em', color: 'var(--auth-kicker)' }}>AI FOOD SCAN</span>
      </div>
      <div style={{ fontWeight: 800, fontSize: '1.25rem', color: 'var(--auth-ink)' }}>Masala Dosa</div>
      <div className="nl-tnum" style={{ color: 'var(--auth-kcal)', fontWeight: 800, fontSize: '1.6rem', margin: '4px 0 16px', whiteSpace: 'nowrap' }}>
        320 kcal
      </div>
      {[['P', '8g', 10], ['C', '52g', 65], ['F', '9g', 25]].map(([k, g, w]) => (
        <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
          <span style={{ fontSize: '.85rem', color: 'var(--auth-macro-label)', width: 12 }}>{k}</span>
          <div style={{ flex: 1, height: 6, borderRadius: 99, background: 'var(--auth-track)' }}>
            <div style={{ width: `${w}%`, height: '100%', borderRadius: 99, background: 'linear-gradient(90deg,#FF8A3C,#FF3D5E)' }} />
          </div>
          <span className="nl-tnum" style={{ fontSize: '.85rem', color: 'var(--auth-ink)', fontWeight: 600 }}>{g}</span>
        </div>
      ))}
      <div style={{ marginTop: 14, fontSize: '.85rem', color: 'var(--auth-logged)', fontWeight: 600 }}>✓ Logged to diary</div>
    </div>
  )
}

function AuthWorkoutCard() {
  return (
    <div style={SHOWCARD}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 14 }}>
        <Dumbbell size={16} color="var(--auth-kicker)" />
        <span style={{ fontSize: '.72rem', fontWeight: 700, letterSpacing: '.2em', color: 'var(--auth-kicker)' }}>WORKOUT</span>
        {/* Turn 14 — this card is an illustration, not a real log: 42:18 /
            312 kcal / 7 of 10 sets are invented numbers. Labelled Sample
            rather than presented as someone's workout. (The food-scan card
            above shows real DB values: Masala Dosa 320 kcal, 8P/52C/9F.) */}
        <span style={{ marginLeft: 'auto', fontSize: '.62rem', fontWeight: 800, letterSpacing: '.14em', color: 'var(--auth-sets)', border: '1px solid var(--auth-track)', borderRadius: 99, padding: '3px 8px' }}>SAMPLE</span>
      </div>
      <div style={{ fontWeight: 700, fontSize: '1.1rem', color: 'var(--auth-ink)' }}>Push Day</div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, margin: '6px 0 16px' }}>
        <span className="nl-tnum" style={{ color: 'var(--auth-ink)', fontWeight: 800, fontSize: '2.5rem', letterSpacing: '-.01em' }}>42:18</span>
        <span className="nl-tnum" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '.9rem', color: 'var(--auth-sets)' }}>
          <Flame size={14} color="var(--auth-flame)" /> 312 kcal
        </span>
      </div>
      <div style={{ height: 6, borderRadius: 99, background: 'var(--auth-track)', overflow: 'hidden' }}>
        <div style={{ width: '70%', height: '100%', borderRadius: 99, background: 'linear-gradient(90deg,#FDB03C,#FF5F6D 55%,#8A63D2)' }} />
      </div>
      <div className="nl-tnum" style={{ marginTop: 10, fontSize: '.85rem', color: 'var(--auth-sets)' }}>7 / 10 sets done</div>
    </div>
  )
}

function AuthShowcase({ quote, author }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 24, width: '100%' }}>
      <AuthScanCard />
      <AuthWorkoutCard />
      <blockquote style={{ margin: '8px 0 0', width: '100%' }}>
        <p style={{ margin: 0, fontSize: '1rem', fontWeight: 400, color: 'var(--auth-quote)', lineHeight: 1.6 }}>
          &ldquo;{quote}&rdquo;<span className="nl-cursorblink" />
        </p>
        <cite style={{ display: 'block', marginTop: 10, fontSize: '.85rem', color: 'var(--auth-cite)', fontStyle: 'normal', textAlign: 'right' }}>
          — {author}
        </cite>
      </blockquote>
    </div>
  )
}

function AuthInput({ icon: Icon, ...props }) {
  return (
    <div style={{ position: 'relative' }}>
      <span className="nl-authicon"><Icon size={18} /></span>
      <input {...props} className="nl-authinput" />
    </div>
  )
}

function AuthPasswordInput({ show, onToggleShow, ...props }) {
  return (
    <div style={{ position: 'relative' }}>
      <span className="nl-authicon"><Lock size={18} /></span>
      <input {...props} type={show ? 'text' : 'password'} className="nl-authinput nl-authinput-pw" />
      <button type="button" onClick={onToggleShow} aria-label={show ? 'Hide password' : 'Show password'} className="nl-autheye">
        {show ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  )
}

function AuthChapter() {
  const [isSignIn, setIsSignIn] = useState(true)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [shake, setShake] = useState(false)
  const [showPw, setShowPw] = useState(false)
  const [showPw2, setShowPw2] = useState(false)
  const [loginForm, setLoginForm] = useState({ email: '', password: '' })
  const [signupForm, setSignupForm] = useState({ name: '', email: '', password: '', confirmPassword: '' })

  const quote = useTypewriter(AUTH_QUOTES[isSignIn ? 'login' : 'signup'].text)

  // Already signed in? Skip straight to the product.
  // Also restores an auth error across the api 401-interceptor reload.
  useEffect(() => {
    try {
      if (localStorage.getItem('nutriai_token')) { window.location.href = '/dashboard'; return }
      const pending = sessionStorage.getItem('nutriai_auth_error')
      if (pending) {
        sessionStorage.removeItem('nutriai_auth_error')
        setError(pending)
        setShake(true)
        setTimeout(() => setShake(false), 600)
        setTimeout(() => document.getElementById('auth')?.scrollIntoView({ behavior: 'auto', block: 'center' }), 60)
      }
    } catch { /* private mode */ }
  }, [])

  const fail = (msg) => {
    try { sessionStorage.setItem('nutriai_auth_error', msg) } catch { /* private mode */ }
    setError(msg)
    setShake(true)
    setTimeout(() => setShake(false), 600)
  }

  const persist = (data, { isSignup = false } = {}) => {
    // Safety net: a tokenless success (e.g. a stale backend) shows its
    // message instead of signing in. Re-registering an existing email now
    // returns 409 "account exists, sign in" via the error path instead.
    if (!data.token) {
      fail(data.message || 'Please sign in with your new account.')
      return
    }
    try { sessionStorage.removeItem('nutriai_auth_error') } catch { /* private mode */ }
    localStorage.setItem('nutriai_token', data.token)
    if (data.refreshToken) localStorage.setItem('nutriai_refresh', data.refreshToken)
    localStorage.setItem('nutriai_user', JSON.stringify(data.user))
    // New accounts go to onboarding first — it collects weight/height/goal
    // and writes personalised calorie + macro targets. The old code sent
    // every signup straight to the dashboard, so nobody ever saw
    // onboarding and everyone kept the flat 2000 kcal default.
    window.location.href = isSignup ? '/onboarding' : '/dashboard'
  }

  const handleLogin = async (e) => {
    e?.preventDefault()
    setLoading(true); setError('')
    try {
      const { data } = await auth.login({ email: loginForm.email, password: loginForm.password })
      persist(data)
    } catch (err) {
      fail(err.response?.data?.error || 'Login failed')
    } finally {
      setLoading(false)
    }
  }

  // One-tap guest access: no name, email or password. Turn 18 — a fresh
  // demo starts EMPTY (no height/weight/goals), so it goes through
  // onboarding like a real signup instead of landing on a dashboard full
  // of someone else's sample progress.
  const handleDemoLogin = async () => {
    setLoading(true); setError('')
    try {
      const { data } = await auth.demoLogin()
      persist(data, { isSignup: true })
    } catch (err) {
      fail(err.response?.data?.error || 'Demo login failed')
    } finally {
      setLoading(false)
    }
  }

  const handleSignup = async (e) => {
    e?.preventDefault()
    setLoading(true); setError('')
    if (signupForm.password !== signupForm.confirmPassword) {
      setLoading(false)
      fail('Passwords do not match')
      return
    }
    try {
      const { data } = await auth.register({ name: signupForm.name, email: signupForm.email, password: signupForm.password })
      persist(data, { isSignup: true })
    } catch (err) {
      fail(err.response?.data?.error || 'Registration failed')
    } finally {
      setLoading(false)
    }
  }

  // Google sign-in: a brand-new Google account goes to onboarding (like
  // a fresh signup); an existing linked account goes to the dashboard.
  const handleGoogleSuccess = (data) => {
    persist(data, { isSignup: data.isNewUser === true })
  }

  const toggleMode = (signIn) => {
    // Also drop the sessionStorage copy fail() saved for the 401-reload
    // restore — otherwise a failed sign-up's error (e.g. password length)
    // resurrects on the sign-in form after any reload.
    try { sessionStorage.removeItem('nutriai_auth_error') } catch { /* private mode */ }
    setIsSignIn(signIn); setError(''); setShowPw(false); setShowPw2(false)
  }

  return (
    <section id="auth" className="nl-auth" style={{
      position: 'relative', minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: '48px 0', overflow: 'hidden', boxSizing: 'border-box',
      background: 'var(--auth-section-bg)',
      transition: 'background .3s ease',
    }}>
      <ThemeToggle />
      {/* ambient wash across the whole section */}
      <div aria-hidden="true" style={{
        position: 'absolute', inset: 0, pointerEvents: 'none',
        background: 'var(--auth-overlay)',
      }} />
      <div className="nl-auth-grid" style={{ position: 'relative', margin: '0 auto', padding: '0 4vw', maxWidth: 1600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6vw' }}>

        {/* frosted form card with ambient blobs */}
        <div className="nl-auth-left" style={{ position: 'relative', width: 'min(37vw, 580px)', flexShrink: 0 }}>
          <motion.div
            animate={shake ? { x: [0, -12, 12, -9, 9, -5, 0] } : { x: 0 }}
            transition={{ duration: 0.45 }}
            style={{
              position: 'relative', borderRadius: 28, padding: '32px 44px', width: '100%', boxSizing: 'border-box',
              background: 'var(--auth-card-bg)',
              backdropFilter: 'var(--auth-card-filter)', WebkitBackdropFilter: 'var(--auth-card-filter)',
              border: 'var(--auth-card-border)',
              boxShadow: 'var(--auth-card-shadow)',
              overflow: 'hidden',
            }}
          >
            <div aria-hidden="true" style={{
              position: 'absolute', inset: 14, borderRadius: 18, pointerEvents: 'none',
              border: 'var(--auth-inner-border)',
            }} />
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, textAlign: 'center', marginBottom: 24 }}>
              <Wordmark size={56} showText={false} />
              <h2 className="nl-authtitle" style={{ margin: 0, fontSize: '1.75rem', fontWeight: 800, color: 'var(--auth-heading)', letterSpacing: '-.01em' }}>
                {isSignIn ? 'Sign in to your account' : 'Create your account'}
              </h2>
              <p className="nl-authsub" style={{ margin: 0, fontSize: '.95rem', color: 'var(--auth-sub)' }}>
                {isSignIn ? 'Welcome back — your coach kept your seat warm.' : 'Free forever. No credit card, no catch.'}
              </p>
            </div>

            {error && (
              <div style={{
                background: 'var(--auth-error-bg)',
                border: 'var(--auth-error-border)',
                color: 'var(--auth-error-color)', padding: '12px 14px', borderRadius: 12, marginBottom: 18, fontSize: '.875rem', textAlign: 'center',
              }}>
                {error}
              </div>
            )}

            {isSignIn ? (
              <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <AuthInput icon={Mail} type="email" placeholder="Email" autoComplete="email" required disabled={loading}
                  value={loginForm.email} onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })} />
                <AuthPasswordInput show={showPw} onToggleShow={() => setShowPw((s) => !s)} placeholder="Password"
                  autoComplete="current-password" required disabled={loading}
                  value={loginForm.password} onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })} />
                <button type="submit" disabled={loading} className="nl-cta" style={{ height: 58, width: '100%', borderRadius: 999, border: 'none', cursor: 'pointer', fontSize: '1.05rem', fontWeight: 800, color: '#FFFFFF', marginTop: 6, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, background: 'var(--brand-gradient)', boxShadow: 'var(--auth-btn-shadow)' }}>
                  {loading ? 'Signing in…' : 'Sign In →'}
                </button>
                <div style={{ textAlign: 'right', marginTop: 10 }}>
                  <a href="/forgot-password" style={{ color: 'var(--auth-link)', fontSize: '.85rem', fontWeight: 600, textDecoration: 'none' }}>Forgot password?</a>
                </div>
              </form>
            ) : (
              <form onSubmit={handleSignup} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <AuthInput icon={User} type="text" placeholder="Full name" autoComplete="name" required disabled={loading}
                  value={signupForm.name} onChange={(e) => setSignupForm({ ...signupForm, name: e.target.value })} />
                <AuthInput icon={Mail} type="email" placeholder="Email" autoComplete="email" required disabled={loading}
                  value={signupForm.email} onChange={(e) => setSignupForm({ ...signupForm, email: e.target.value })} />
                <AuthPasswordInput show={showPw} onToggleShow={() => setShowPw((s) => !s)} placeholder="Password"
                  autoComplete="new-password" required disabled={loading}
                  value={signupForm.password} onChange={(e) => setSignupForm({ ...signupForm, password: e.target.value })} />
                <AuthPasswordInput show={showPw2} onToggleShow={() => setShowPw2((s) => !s)} placeholder="Confirm password"
                  autoComplete="new-password" required disabled={loading}
                  value={signupForm.confirmPassword} onChange={(e) => setSignupForm({ ...signupForm, confirmPassword: e.target.value })} />
                <button type="submit" disabled={loading} className="nl-cta" style={{ height: 58, width: '100%', borderRadius: 999, border: 'none', cursor: 'pointer', fontSize: '1.05rem', fontWeight: 800, color: '#FFFFFF', marginTop: 6, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, background: 'var(--brand-gradient)', boxShadow: 'var(--auth-btn-shadow)' }}>
                  {loading ? 'Creating account…' : 'Sign Up →'}
                </button>
              </form>
            )}

            {/* Google sign-in (Turn 23) — hidden until GOOGLE_CLIENT_ID is
                set in Vercel; the button is Google's own rendered button. */}
            <GoogleSignIn
              isSignIn={isSignIn}
              disabled={loading}
              onSuccess={handleGoogleSuccess}
              onError={fail}
            />

            <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '20px 0 0' }}>
              <div style={{ flex: 1, height: 1, background: 'var(--auth-card-border-color, rgba(0,0,0,0.1))' }} />
              <span style={{ color: 'var(--auth-sub)', fontSize: '.8rem' }}>or</span>
              <div style={{ flex: 1, height: 1, background: 'var(--auth-card-border-color, rgba(0,0,0,0.1))' }} />
            </div>
            <button type="button" onClick={handleDemoLogin} disabled={loading} style={{
              height: 52, width: '100%', borderRadius: 999, cursor: 'pointer', fontSize: '1rem', fontWeight: 700,
              color: 'var(--auth-heading)', marginTop: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
              background: 'transparent', border: '2px solid var(--auth-badge-border, rgba(0,0,0,0.12))',
            }}>
              {loading ? 'Opening demo…' : 'Try demo — no sign-up needed'}
            </button>
            <p style={{ textAlign: 'center', color: 'var(--auth-sub)', fontSize: '.78rem', margin: '10px 0 0' }}>
              Demo opens a fresh private guest account — nothing you log is shared with other guests. You can reset it anytime from your profile.
            </p>

            <p style={{ textAlign: 'center', color: 'var(--auth-sub)', fontSize: '.9rem', margin: '18px 0 0', whiteSpace: 'nowrap' }}>
              {isSignIn ? "Don't have an account?" : 'Already have an account?'}{' '}
              <button onClick={() => toggleMode(!isSignIn)} style={{
                background: 'none', border: 'none', color: 'var(--auth-link)', fontWeight: 700, cursor: 'pointer',
                fontSize: '.9rem', textDecoration: 'underline', textUnderlineOffset: 4,
              }}>
                {isSignIn ? 'Sign up' : 'Sign in'}
              </button>
            </p>
          </motion.div>
        </div>

        {/* showcase cards + typewriter quote */}
        <div className="nl-auth-deco nl-auth-right" style={{
          position: 'relative', width: 'min(26vw, 400px)', flexShrink: 0, alignSelf: 'flex-start',
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        }}>
          <AuthShowcase quote={quote} author={AUTH_QUOTES[isSignIn ? 'login' : 'signup'].author} />
        </div>
      </div>
    </section>
  )
}


/* ── Minimal footer ─────────────────────────────────────────────── */
/* ── Theme toggle: small fixed button, top-right ───────────────────────── */
function ThemeToggle() {
  const { theme, toggleTheme } = useTheme()
  const dark = theme === 'dark'
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={dark ? 'Light mode' : 'Dark mode'}
      style={{
        position: 'fixed', top: 20, right: 20, zIndex: 50,
        width: 42, height: 42, borderRadius: '50%', padding: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: 'var(--auth-card-bg)',
        border: '1px solid var(--auth-warm-border)',
        boxShadow: 'var(--auth-card-shadow)',
        backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)',
        color: 'var(--auth-kicker)', cursor: 'pointer',
        transition: 'transform .2s ease, background .3s ease, border-color .3s ease',
      }}
      onMouseEnter={(e) => { e.currentTarget.style.transform = 'scale(1.08)' }}
      onMouseLeave={(e) => { e.currentTarget.style.transform = 'scale(1)' }}
    >
      {dark ? <Sun size={18} strokeWidth={2} /> : <Moon size={18} strokeWidth={2} />}
    </button>
  )
}

/* ── Landing: hero + features + how it works + pricing + footer ─────── */
/* The page used to be sign-in only. Everything claimed below is a real,
   shipped feature — no invented stats, testimonials or paid tiers. */
const FEATURES = [
  { icon: '🍲', title: 'Log food your way', text: 'Search a 300+ Indian food database, scan a barcode, photograph your plate, or just say what you ate.' },
  { icon: '🧠', title: 'A coach that learns you', text: 'Targets are computed from your body and goals — then relearned from your weight trend and intake, not a flat 2,000 kcal.' },
  { icon: '⚡', title: 'Readiness, every morning', text: 'Sleep, recent training and the soreness you log combine into one honest score. Nothing is guessed.' },
  { icon: '💬', title: 'AI chat that knows you', text: 'Ask NutriBot anything — it answers with your real weight, goal and targets, not generic numbers.' },
  { icon: '🏋️', title: 'Training that counts', text: 'Log workouts with sets and reps, track streaks, earn badges, and see your week in a designed recap.' },
  { icon: '👥', title: 'Better with people', text: 'Share milestones with the community, cheer others on, and keep your streak alive together.' },
]

function LandingHero() {
  return (
    <header style={{ position: 'relative', padding: '72px 4vw 56px', maxWidth: 1200, margin: '0 auto', textAlign: 'center' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 28 }}>
        <Wordmark size={44} color="var(--text-primary)" />
      </div>
      <p className="nl-kicker" style={{ color: '#FF8A3C', margin: '0 0 18px' }}>AI nutrition coach · Free forever</p>
      <h1 className="nl-campaign" style={{ margin: '0 auto', fontSize: 'clamp(2.4rem, 6.5vw, 4.6rem)', maxWidth: 900 }}>
        Eat the food you love.<br />Know what it&apos;s doing.
      </h1>
      <p style={{ maxWidth: 640, margin: '22px auto 0', fontSize: '1.08rem', lineHeight: 1.65, color: 'var(--text-muted)' }}>
        Log dal rice in seconds, get targets built for your body, and watch your coach learn from your
        actual weight trend — not a generic chart.
      </p>
      <div style={{ display: 'flex', gap: 14, justifyContent: 'center', flexWrap: 'wrap', marginTop: 32 }}>
        <a href="#auth" className="nl-cta" style={{ display: 'inline-flex', alignItems: 'center', padding: '15px 32px', fontSize: '1rem', textDecoration: 'none' }}>Start free →</a>
        <a href="#auth" style={{ display: 'inline-flex', alignItems: 'center', padding: '15px 32px', fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)', textDecoration: 'none', border: '1px solid var(--input-border)', borderRadius: 14 }}>Try the demo — no sign-up</a>
      </div>
      <p style={{ marginTop: 18, fontSize: '.85rem', color: 'var(--text-muted)' }}>Free forever · No credit card · 300+ Indian foods</p>
    </header>
  )
}

function LandingFeatures() {
  return (
    <section style={{ padding: '20px 4vw 64px', maxWidth: 1200, margin: '0 auto' }}>
      <h2 className="nl-campaign" style={{ fontSize: 'clamp(1.5rem, 3vw, 2rem)', margin: '0 0 8px' }}>Everything you need. Nothing you don&apos;t.</h2>
      <p style={{ color: 'var(--text-muted)', margin: '0 0 28px', fontSize: '0.98rem' }}>Every feature below is live in the app today.</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
        {FEATURES.map(f => (
          <div key={f.title} className="nl-glass" style={{ borderRadius: 20, padding: '24px' }}>
            <div style={{ fontSize: '1.7rem', marginBottom: 12 }}>{f.icon}</div>
            <div style={{ fontWeight: 800, fontSize: '1.05rem', marginBottom: 6 }}>{f.title}</div>
            <div style={{ color: 'var(--text-muted)', fontSize: '0.92rem', lineHeight: 1.6 }}>{f.text}</div>
          </div>
        ))}
      </div>
    </section>
  )
}

function LandingHow() {
  const steps = [
    { n: '1', title: 'Log honestly', text: 'Meals, workouts, sleep, water, weight — thirty seconds a day, in the way that suits you.' },
    { n: '2', title: 'Watch it learn', text: 'Your TDEE is fitted from your weight trend and intake. The more you log, the truer it gets.' },
    { n: '3', title: 'Adjust and keep going', text: 'Targets, readiness and forecasts move with you. Streaks and badges keep the habit alive.' },
  ]
  return (
    <section style={{ padding: '0 4vw 64px', maxWidth: 1200, margin: '0 auto' }}>
      <h2 className="nl-campaign" style={{ fontSize: 'clamp(1.5rem, 3vw, 2rem)', margin: '0 0 28px' }}>How it works</h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
        {steps.map(st => (
          <div key={st.n} style={{ borderTop: '2px solid color-mix(in srgb, var(--pop-coral) 40%, transparent)', paddingTop: 16 }}>
            <div style={{ fontFamily: "'Clash Display',sans-serif", fontSize: '2rem', fontWeight: 800, color: '#FF8A3C' }}>{st.n}</div>
            <div style={{ fontWeight: 800, fontSize: '1.05rem', margin: '8px 0 6px' }}>{st.title}</div>
            <div style={{ color: 'var(--text-muted)', fontSize: '0.92rem', lineHeight: 1.6 }}>{st.text}</div>
          </div>
        ))}
      </div>
    </section>
  )
}

function LandingPricing() {
  return (
    <section style={{ padding: '0 4vw 64px', maxWidth: 1200, margin: '0 auto' }}>
      <h2 className="nl-campaign" style={{ fontSize: 'clamp(1.5rem, 3vw, 2rem)', margin: '0 0 28px' }}>Pricing</h2>
      <div className="nl-glass" style={{ borderRadius: 24, padding: '32px', maxWidth: 560 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
          <span style={{ fontFamily: "'Clash Display',sans-serif", fontSize: '2.6rem', fontWeight: 800 }}>₹0</span>
          <span style={{ fontWeight: 700 }}>Free — forever</span>
        </div>
        <p style={{ color: 'var(--text-muted)', lineHeight: 1.65, margin: '14px 0 0' }}>
          Every feature on this page: food logging, barcode and photo scan, AI coach and chat,
          adaptive targets, readiness, workouts, community and recaps. No credit card, no trial
          that turns into a bill, no paid tier.
        </p>
      </div>
    </section>
  )
}

function LandingFooter() {
  return (
    <footer style={{ borderTop: '1px solid color-mix(in srgb, var(--pop-coral) 12%, transparent)', padding: '32px 4vw 40px', maxWidth: 1200, margin: '0 auto', display: 'flex', justifyContent: 'space-between', gap: 20, flexWrap: 'wrap', alignItems: 'center' }}>
      <div>
        <Wordmark size={28} color="var(--text-primary)" />
        <div style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginTop: 4 }}>Track nutrition. Predict health. Get fit with AI.</div>
      </div>
      <nav style={{ display: 'flex', gap: 20, flexWrap: 'wrap', fontSize: '0.9rem' }}>
        <a href="/privacy" style={{ color: 'var(--text-muted)', textDecoration: 'none' }}>Privacy</a>
        <a href="/terms" style={{ color: 'var(--text-muted)', textDecoration: 'none' }}>Terms</a>
        <a href="/help" style={{ color: 'var(--text-muted)', textDecoration: 'none' }}>Help</a>
        <a href="#top" style={{ color: 'var(--text-muted)', textDecoration: 'none' }}>Back to top ↑</a>
      </nav>
    </footer>
  )
}

/* ── Page composition: landing + sign-in ──────────────────────────────── */
export default function SignInPage() {
  return (
    <div className="nl-root" id="top">
      <style>{LANDING_CSS}</style>
      <LandingHero />
      <LandingFeatures />
      <LandingHow />
      <LandingPricing />
      <AuthChapter />
      <LandingFooter />
    </div>
  )
}
