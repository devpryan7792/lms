/**
 * LMS Tailwind theme preset — "Onyx & Amber"
 *
 * Source of truth: LMS_Design_Brief.md.
 *
 * Single, warm amber accent over a layered slate/onyx surface stack.
 * Used by apps/frontend/tailwind.config.ts (PR 3).
 */
/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Surface stack (darkest → lightest)
        bg: {
          base:     '#090A0F', // Main app background
          subtle:   '#12141D', // Cards, sidebars
          muted:    '#1A1D27', // Hover, disabled, dividers
          emphasis: '#282C3A', // Active, pressed states
        },
        border: {
          subtle:  '#1F2332',
          DEFAULT: '#363B4D',
          focus:   '#F59E0B',
        },
        text: {
          primary:   '#F8FAFC',
          secondary: '#94A3B8',
          muted:     '#64748B',
          disabled:  '#334155',
          // Used for text on amber background
          inverse:   '#000000',
        },
        // Single warm accent — "Intellectual Amber"
        accent: {
          50:  '#FFFBEB',
          100: '#FEF3C7',
          200: '#FDE68A',
          300: '#FCD34D',
          400: '#FBBF24',
          500: '#F59E0B',
          600: '#D97706',
          700: '#B45309',
          800: '#92400E',
          900: '#78350F',
          DEFAULT: '#F59E0B',
        },
        // Functional
        success: {
          bg:     '#022C22',
          border: '#059669',
          text:   '#34D399',
        },
        warning: {
          bg:     '#422006',
          border: '#EA580C',
          text:   '#FB923C',
        },
        danger: {
          bg:     '#4C0519',
          border: '#E11D48',
          text:   '#FB7185',
        },
        info: {
          bg:     '#082F49',
          border: '#0284C7',
          text:   '#38BDF8',
        },
      },
      fontFamily: {
        sans: [
          'Inter',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'Segoe UI',
          'Roboto',
          'sans-serif',
        ],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      borderRadius: {
        xs: '4px',
        sm: '6px',
        md: '8px',
        lg: '12px',
        xl: '12px', // cards strictly use 12px per brief
        '2xl': '16px',
      },
      boxShadow: {
        'inset-stroke': 'inset 0 0 0 1px rgba(255, 255, 255, 0.04)',
        glow: '0 0 0 3px rgba(245, 158, 11, 0.35)',
      },
      transitionTimingFunction: {
        crisp: 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
      transitionDuration: {
        crisp: '180ms',
      },
    },
  },
  plugins: [],
}
