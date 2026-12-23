// Tailwind configuration for the website.
//
// Every colour is a CSS variable, so dark mode only has to swap the
// variables (see the plugin at the bottom). Pages keep using ordinary
// classes such as bg-white or text-gray-600 and get dark mode for free.

const plugin = require('tailwindcss/plugin');
const twColors = require('tailwindcss/colors');

const PALETTES = ['gray', 'indigo', 'sky', 'blue', 'red', 'lime', 'emerald', 'yellow'];
const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];

const rgb = (hex) => {
  const n = parseInt(hex.replace('#', ''), 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
};
const ref = (name) => `rgb(var(--c-${name}) / <alpha-value>)`;

// Dark mode: greys are hand-tuned so cards sit slightly above the page;
// coloured palettes are mirrored (100 <-> 900, 200 <-> 800, ...).
const DARK_GREYS = {
  white: '23 29 42', black: '255 255 255',
  50: '30 38 54', 100: '13 17 26', 200: '45 55 72', 300: '63 74 92', 400: '107 114 128',
  500: '156 163 175', 600: '176 184 196', 700: '209 213 219', 800: '229 231 235',
  900: '243 244 246', 950: '249 250 251',
};
const mirror = (s) => (s === 50 ? 950 : s === 950 ? 50 : 1000 - s);

function vars(mode) {
  const out = {
    '--c-white': mode === 'light' ? '255 255 255' : DARK_GREYS.white,
    '--c-black': mode === 'light' ? '0 0 0' : DARK_GREYS.black,
  };
  for (const p of PALETTES) {
    for (const s of SHADES) {
      out[`--c-${p}-${s}`] =
        mode === 'light' ? rgb(twColors[p][s])
        : p === 'gray' ? DARK_GREYS[s]
        : rgb(twColors[p][mirror(s)]);
    }
  }
  return out;
}

const colors = { transparent: 'transparent', current: 'currentColor', white: ref('white'), black: ref('black') };
for (const p of PALETTES) {
  colors[p] = Object.fromEntries(SHADES.map((s) => [s, ref(`${p}-${s}`)]));
}

module.exports = {
  content: ['./*.html', './ar/*.html', './notes/*.html', './js/*.js'],
  theme: { colors },
  plugins: [
    plugin(({ addBase }) => {
      const dark = { ...vars('dark'), colorScheme: 'dark' };
      addBase({
        ':root': { ...vars('light'), colorScheme: 'light' },
        '@media (prefers-color-scheme: dark)': { ':root:not([data-theme="light"])': dark },
        ':root[data-theme="dark"]': dark,
      });
    }),
  ],
};
