// NutriAI Design System — canonical tokens (Turn 15).
// Single source of truth. These values MUST match app/globals.css
// (:root / html[data-theme="dark"] CSS variables) and tailwind.config.js
// (theme.extend.colors.pop / brand / ink / paper). The old file was a
// third, competing system (green #22c55e primary, Inter fonts, dark-only
// #0a0a0f surfaces) that nothing imported — it has been rewritten to the
// one system the app actually ships: warm paper/charcoal + Aurora Pop
// accents, Clash Display / Satoshi. See lib/design-system.test.js, which
// asserts the token values and the muted-text contrast ratios.
export const designTokens = {
  // Color Palette — Aurora Pop on warm paper (light) / charcoal (dark)
  colors: {
    // Brand / accent — same hexes as --pop-* in globals.css
    brand: {
      coral: '#FF6B5E',
      'coral-deep': '#E14E42',
      'coral-soft': '#FFD9D4',
      amber: '#FFB020',
      'amber-deep': '#D98A06',
      'amber-soft': '#FFE9C2',
      violet: '#7B61FF',
      'violet-deep': '#5B3DF0',
      'violet-soft': '#DDD3FF',
      indigo: '#5B5BD6',
      'indigo-deep': '#4343B8',
      'indigo-soft': '#D5D5F5',
      cyan: '#22D3EE',
      'cyan-deep': '#0E9DB8',
      'cyan-soft': '#C8F3FA',
      lime: '#9DCE2C',
      'lime-deep': '#7AA81E',
      'lime-soft': '#E4F4C4',
      blue: '#15B2CF', // --accent (light) / --accent-deep #0D7F9B
      'blue-deep': '#0D7F9B',
      'blue-soft': '#B5E5F2',
      glow: '#4FD3ED',
    },
    // Surfaces + text — light theme first, dark in `dark`
    light: {
      background: '#F5F1E8', // --bg-primary
      surface: '#FFFFFF', // --card-solid
      text: {
        // Turn 15: muted was #78716C (4.26:1 on paper, below WCAG AA 4.5:1);
        // #5F5952 is 6.13:1 on paper and 6.91:1 on white.
        primary: '#1C1917',
        muted: '#5F5952',
        faint: '#57534E',
      },
    },
    dark: {
      background: '#141110', // --bg-primary
      surface: '#221C17', // --card-solid
      text: {
        primary: '#F7F1E6',
        muted: '#A8A29E', // 7.45:1 on #141110 — already passed, unchanged
        faint: '#D6D3D1',
      },
    },
    // Semantic — shared across themes
    semantic: {
      success: '#22c55e',
      warning: '#f97316',
      error: '#ef4444',
      info: '#3b82f6',
    },
  },

  // Typography — Clash Display for display, Satoshi for body (globals.css,
  // tailwind.config.js fontFamily). No Inter anywhere in the shipped UI.
  typography: {
    fontFamily: {
      display: ['Clash Display', 'sans-serif'],
      body: ['Satoshi', 'sans-serif'],
      mono: ['JetBrains Mono', 'Fira Code', 'monospace'],
    },
    fontSize: {
      xs: ['0.75rem', { lineHeight: '1rem' }],
      sm: ['0.875rem', { lineHeight: '1.25rem' }],
      base: ['1rem', { lineHeight: '1.5rem' }],
      lg: ['1.125rem', { lineHeight: '1.75rem' }],
      xl: ['1.25rem', { lineHeight: '1.75rem' }],
      '2xl': ['1.5rem', { lineHeight: '2rem' }],
      '3xl': ['1.875rem', { lineHeight: '2.25rem' }],
      '4xl': ['2.25rem', { lineHeight: '2.5rem' }],
      '5xl': ['3rem', { lineHeight: '1' }],
      '6xl': ['3.75rem', { lineHeight: '1' }],
    },
    fontWeight: {
      thin: '100',
      light: '300',
      normal: '400',
      medium: '500',
      semibold: '600',
      bold: '700',
      extrabold: '800',
      black: '900',
    },
  },

  // Spacing
  spacing: {
    0: '0px',
    1: '0.25rem', // 4px
    2: '0.5rem', // 8px
    3: '0.75rem', // 12px
    4: '1rem', // 16px
    5: '1.25rem', // 20px
    6: '1.5rem', // 24px
    8: '2rem', // 32px
    10: '2.5rem', // 40px
    12: '3rem', // 48px
    16: '4rem', // 64px
    20: '5rem', // 80px
    24: '6rem', // 96px
  },

  // Border Radius
  borderRadius: {
    none: '0',
    sm: '0.125rem', // 2px
    base: '0.25rem', // 4px
    md: '0.375rem', // 6px
    lg: '0.5rem', // 8px
    xl: '0.75rem', // 12px
    '2xl': '1rem', // 16px
    '3xl': '1.5rem', // 24px
    full: '9999px',
  },

  // Shadows
  shadows: {
    sm: '0 1px 2px 0 rgb(0 0 0 / 0.05)',
    base: '0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)',
    md: '0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)',
    lg: '0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)',
    xl: '0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)',
    glow: {
      coral: '0 0 20px rgb(255 107 94 / 0.3)',
      violet: '0 0 20px rgb(123 97 255 / 0.3)',
      blue: '0 0 20px rgb(21 178 207 / 0.3)',
      amber: '0 0 20px rgb(255 176 32 / 0.3)',
    },
  },

  // Gradients — the brand gradient is --brand-gradient in globals.css
  gradients: {
    brand: 'linear-gradient(135deg, #FF6B5E, #FFB020 52%, #7B61FF)',
    coral: 'linear-gradient(135deg, #FF6B5E 0%, #E14E42 100%)',
    blue: 'linear-gradient(135deg, #15B2CF 0%, #0D7F9B 100%)',
    violet: 'linear-gradient(135deg, #7B61FF 0%, #5B3DF0 100%)',
  },

  // Animations
  animations: {
    duration: {
      fast: '150ms',
      normal: '250ms',
      slow: '350ms',
      slower: '500ms',
    },
    easing: {
      ease: 'cubic-bezier(0.4, 0, 0.2, 1)',
      easeIn: 'cubic-bezier(0.4, 0, 1, 1)',
      easeOut: 'cubic-bezier(0, 0, 0.2, 1)',
      bounce: 'cubic-bezier(0.68, -0.55, 0.265, 1.55)',
    },
    keyframes: {
      fadeIn: 'fadeIn 0.5s ease-out',
      slideUp: 'slideUp 0.3s ease-out',
      scaleIn: 'scaleIn 0.2s ease-out',
      float: 'float 6s ease-in-out infinite',
      pulse: 'pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite',
      spin: 'spin 1s linear infinite',
    },
  },
}

export default designTokens
