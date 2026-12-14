import type { Config } from 'tailwindcss';

// Schoolhunt design tokens. Change the brand here and the whole app follows.
const config: Config = {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        display: ['"Plus Jakarta Sans"', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        hand: ['Caveat', 'cursive'],
      },
      colors: {
        // Primary: a deep, confident green (growth, "correct").
        brand: {
          50: '#EDFAF4',
          100: '#D3F3E4',
          200: '#A8E6CB',
          300: '#71D3AC',
          400: '#3DBB8A',
          500: '#18A271',
          600: '#0C8C5F',
          700: '#087550',
          800: '#085E41',
          900: '#074C36',
          950: '#032B1F',
        },
        // Ink: near-black navy for headings and dark sections.
        ink: {
          50: '#F5F7FA',
          100: '#E9EDF3',
          200: '#D3DAE5',
          300: '#A9B5C7',
          400: '#7A889E',
          500: '#566479',
          600: '#3D4A5E',
          700: '#2A3547',
          800: '#1A2333',
          900: '#111827',
          950: '#0A0F1C',
        },
        // Saffron: a warm highlight, used sparingly.
        saffron: {
          50: '#FFF8EB',
          100: '#FEEBC8',
          200: '#FDD58C',
          300: '#FCBB4E',
          400: '#F9A325',
          500: '#EE8A0D',
          600: '#D26A08',
          700: '#AE4E0B',
          800: '#8D3E10',
          900: '#743410',
          950: '#431804',
        },
      },
      boxShadow: {
        card: '0 1px 2px 0 rgba(16, 24, 40, 0.04)',
        lift: '0 1px 2px rgba(16, 24, 40, 0.04), 0 8px 24px -6px rgba(16, 24, 40, 0.10)',
        pop: '0 2px 6px rgba(16, 24, 40, 0.06), 0 24px 48px -12px rgba(16, 24, 40, 0.18)',
      },
      letterSpacing: {
        tightest: '-0.035em',
      },
    },
  },
  plugins: [],
};

export default config;
