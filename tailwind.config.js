/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        rounded: [
          '"Quicksand"',
          '"Zen Maru Gothic"',
          '"Noto Sans TC"',
          '-apple-system',
          'BlinkMacSystemFont',
          '"PingFang TC"',
          'sans-serif',
        ],
      },
    },
  },
  plugins: [],
};
