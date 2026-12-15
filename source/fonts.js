// Fonts the duo can pick from in Settings. The files live in ./fonts so they work offline.
// Each device remembers its own choice.
const V = (id, name, extra = {}) => ({ id, name, files: [[`fonts/${id}.woff2`, '100 900']], ...extra });
const S = (id, name, extra = {}) => ({ id, name, files: [[`fonts/${id}-400.woff2`, '400'], [`fonts/${id}-700.woff2`, '700']], ...extra });

export const FONTS = [
  { id: 'system', name: 'iPad standard', files: [] },
  V('inter', 'Inter'),
  V('outfit', 'Outfit'),
  V('space-grotesk', 'Space Grotesk'),
  V('bricolage-grotesque', 'Bricolage Grotesque'),
  S('barlow-semi-condensed', 'Barlow Semi Condensed'),
  V('sora', 'Sora'),
  V('plus-jakarta-sans', 'Plus Jakarta Sans'),
  V('lexend', 'Lexend'),
  V('rubik', 'Rubik'),
  V('syne', 'Syne'),
  V('oswald', 'Oswald'),
  V('josefin-sans', 'Josefin Sans'),
  V('figtree', 'Figtree'),
  V('dm-sans', 'DM Sans'),
  V('work-sans', 'Work Sans'),
  V('nunito', 'Nunito'),
  V('montserrat', 'Montserrat'),
  S('poppins', 'Poppins'),
  V('raleway', 'Raleway'),
  V('quicksand', 'Quicksand'),
  V('roboto-condensed', 'Roboto Condensed'),
  V('fredoka', 'Fredoka'),
  V('unbounded', 'Unbounded'),
  V('caveat', 'Caveat', { size: 1.2 }),
  V('jetbrains-mono', 'JetBrains Mono'),
];

export const FONT_FILES = FONTS.flatMap(f => f.files.map(x => './' + x[0]));
const fam = f => `xy-${f.id}`;
export const fontStack = f => f.id === 'system' ? '' : `'${fam(f)}',-apple-system,system-ui,sans-serif`;

// @font-face rules for every font (the browser only downloads the ones actually shown)
const style = document.createElement('style');
style.textContent = FONTS.flatMap(f => f.files.map(([src, w]) =>
  `@font-face{font-family:'${fam(f)}';src:url('${src}') format('woff2');font-weight:${w};font-display:swap}`)).join('\n');
document.head.appendChild(style);

export let FONT = 'system';
try { FONT = localStorage.getItem('xy-font') || 'system'; } catch (e) {}

export function applyFont(id) {
  const f = FONTS.find(x => x.id === id) || FONTS[0];
  FONT = f.id;
  try { localStorage.setItem('xy-font', f.id); } catch (e) {}
  const r = document.documentElement.style;
  if (f.id === 'system') { r.removeProperty('--ui'); r.removeProperty('--mono'); }
  else { r.setProperty('--ui', fontStack(f)); r.setProperty('--mono', fontStack(f)); }
  return f;
}
applyFont(FONT);
