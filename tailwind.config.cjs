module.exports = {
  darkMode: 'class',
  content: ['docs/index.html', 'docs/js/app.js'],
  theme: {
    extend: {
      fontFamily: {
        display: ['Bodoni Moda', 'Georgia', 'serif'],
        sans: ['Poppins', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      colors: { paper: '#F4F3EF', obsidian: '#0A0A0B' },
    },
  },
};
