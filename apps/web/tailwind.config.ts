import type { Config } from 'tailwindcss';

const cssVarColor = (varName: string) => `rgb(var(${varName}) / <alpha-value>)`;

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        brand: {
          50: cssVarColor('--sc-brand-50'),
          100: cssVarColor('--sc-brand-100'),
          200: cssVarColor('--sc-brand-200'),
          300: cssVarColor('--sc-brand-300'),
          400: cssVarColor('--sc-brand-400'),
          500: cssVarColor('--sc-brand-500'),
          600: cssVarColor('--sc-brand-600'),
          700: cssVarColor('--sc-brand-700'),
          800: cssVarColor('--sc-brand-800'),
          900: cssVarColor('--sc-brand-900'),
        },
        forest: {
          950: cssVarColor('--sc-forest-950'),
          900: cssVarColor('--sc-forest-900'),
          850: cssVarColor('--sc-forest-850'),
          800: cssVarColor('--sc-forest-800'),
          700: cssVarColor('--sc-forest-700'),
          600: cssVarColor('--sc-forest-600'),
        },
        emerald: {
          50: cssVarColor('--sc-emerald-50'),
          100: cssVarColor('--sc-emerald-100'),
          200: cssVarColor('--sc-emerald-200'),
          300: cssVarColor('--sc-emerald-300'),
          400: cssVarColor('--sc-emerald-400'),
          500: cssVarColor('--sc-emerald-500'),
          600: cssVarColor('--sc-emerald-600'),
          700: cssVarColor('--sc-emerald-700'),
          800: cssVarColor('--sc-emerald-800'),
          900: cssVarColor('--sc-emerald-900'),
          950: cssVarColor('--sc-emerald-950'),
        },
        limeglow: {
          300: cssVarColor('--sc-limeglow-300'),
          400: cssVarColor('--sc-limeglow-400'),
          500: cssVarColor('--sc-limeglow-500'),
        },
        porcelain: {
          50: cssVarColor('--sc-porcelain-50'),
          100: cssVarColor('--sc-porcelain-100'),
          200: cssVarColor('--sc-porcelain-200'),
        },
      },
      boxShadow: {
        shell: '0 20px 50px -15px rgba(6, 21, 20, 0.22)',
        card: '0 1px 2px rgba(15, 23, 42, 0.04), 0 4px 16px -6px rgba(15, 23, 42, 0.06)',
        elevated: '0 12px 32px -10px rgba(15, 23, 42, 0.14)',
        lime: '0 6px 20px -5px rgb(var(--sc-limeglow-400) / 0.42)',
      },
      borderRadius: {
        '2xl': '0.95rem',
        '3xl': '1.25rem',
      },
    },
  },
  plugins: [],
};

export default config;
