// Text colours the duo can change in Settings. Each device keeps its own.
export const COLOUR_SLOTS = [
  { id: 'title', name: 'Song titles', v: '--c-title', def: '#f2effc' },
  { id: 'muted', name: 'Artists and small print', v: '--muted', def: '#9b95bd' },
  { id: 'chord', name: 'Chords', v: '--c-chord', def: '#f2effc' },
  { id: 'sec', name: 'Section names', v: '--c-sec', def: '#4fd1f0' },
  { id: 'lyric', name: 'Lyrics', v: '--c-lyric', def: '#f2effc' },
  { id: 'warn', name: 'Capo, repeats and warnings', v: '--warn', def: '#f4b942' },
  { id: 'accent', name: 'Highlights and buttons', v: '--accent', def: '#4fd1f0' },
  { id: 'alex', name: 'Alex singing', v: '--c-alex', def: '#b46cff' },
  { id: 'carey', name: 'Carey singing', v: '--c-carey', def: '#4fd1f0' },
  { id: 'both', name: 'Both singing', v: '--c-both', def: '#f4b942' },
  { id: 'harmony', name: 'Harmony', v: '--c-harmony', def: '#ff7ab6' },
];

let saved = {};
try { saved = JSON.parse(localStorage.getItem('xy-colours') || '{}') || {}; } catch (e) { saved = {}; }

export const colourOf = id => saved[id] || COLOUR_SLOTS.find(s => s.id === id).def;
export const isCustom = id => !!saved[id];
export const anyCustom = () => Object.keys(saved).length > 0;

// Dark or light text for buttons filled with the highlight colour, whichever reads better
function inkFor(hex) {
  const n = parseInt(hex.slice(1), 16), r = n >> 16 & 255, g = n >> 8 & 255, b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) > 140 ? '#04202a' : '#ffffff';
}

function apply() {
  const r = document.documentElement.style;
  COLOUR_SLOTS.forEach(s => saved[s.id] ? r.setProperty(s.v, saved[s.id]) : r.removeProperty(s.v));
  if (saved.accent) r.setProperty('--accent-ink', inkFor(saved.accent)); else r.removeProperty('--accent-ink');
}

function store() { try { localStorage.setItem('xy-colours', JSON.stringify(saved)); } catch (e) {} }

// live = while dragging the picker (not saved yet)
export function setColour(id, hex, live) {
  const s = COLOUR_SLOTS.find(x => x.id === id); if (!s) return;
  if (hex.toLowerCase() === s.def) delete saved[id]; else saved[id] = hex.toLowerCase();
  apply(); if (!live) store();
}
export function resetColour(id) { delete saved[id]; apply(); store(); }
export function resetAllColours() { saved = {}; apply(); store(); }
apply();
