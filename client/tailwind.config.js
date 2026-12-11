/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          primary: '#8E2485',
          primaryHover: '#731B6B',
          secondary: '#B07D4F',
          bg: '#FAF7F2',
          surface: '#FFFFFF',
          text: '#2A1F29',
          muted: '#746773',
          border: '#EAE1E8',
          success: '#249A57',
          warning: '#D99126',
          danger: '#C94D4D',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
