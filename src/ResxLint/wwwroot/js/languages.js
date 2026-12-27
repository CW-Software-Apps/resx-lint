// Languages offered by "Add language" and the small flags shown next to language codes.

// Code used in the file name (AppResources.fr-FR.resx) and name shown to the user. Any other code can be typed.
export const LANGUAGES = [
  ['ar', 'Arabic'],
  ['bg', 'Bulgarian'],
  ['ca', 'Catalan'],
  ['zh-CN', 'Chinese (Simplified)'],
  ['zh-Hans', 'Chinese (Simplified, any region)'],
  ['zh-TW', 'Chinese (Traditional)'],
  ['zh-Hant', 'Chinese (Traditional, any region)'],
  ['hr', 'Croatian'],
  ['cs', 'Czech'],
  ['da', 'Danish'],
  ['nl', 'Dutch'],
  ['nl-NL', 'Dutch (Netherlands)'],
  ['en', 'English'],
  ['en-GB', 'English (UK)'],
  ['en-US', 'English (US)'],
  ['fi', 'Finnish'],
  ['fr', 'French'],
  ['fr-FR', 'French (France)'],
  ['de', 'German'],
  ['de-DE', 'German (Germany)'],
  ['el', 'Greek'],
  ['he', 'Hebrew'],
  ['hi', 'Hindi'],
  ['hu', 'Hungarian'],
  ['id', 'Indonesian'],
  ['it', 'Italian'],
  ['it-IT', 'Italian (Italy)'],
  ['ja', 'Japanese'],
  ['ja-JP', 'Japanese (Japan)'],
  ['ko', 'Korean'],
  ['ko-KR', 'Korean (Korea)'],
  ['nb', 'Norwegian'],
  ['pl', 'Polish'],
  ['pl-PL', 'Polish (Poland)'],
  ['pt', 'Portuguese'],
  ['pt-BR', 'Portuguese (Brazil)'],
  ['pt-PT', 'Portuguese (Portugal)'],
  ['ro', 'Romanian'],
  ['ru', 'Russian'],
  ['ru-RU', 'Russian (Russia)'],
  ['sk', 'Slovak'],
  ['es', 'Spanish'],
  ['es-MX', 'Spanish (Mexico)'],
  ['es-ES', 'Spanish (Spain)'],
  ['sv', 'Swedish'],
  ['th', 'Thai'],
  ['tr', 'Turkish'],
  ['tr-TR', 'Turkish (Turkey)'],
  ['uk', 'Ukrainian'],
  ['vi', 'Vietnamese'],
];

// Windows renders regional-indicator flag emoji as plain two-letter text (no color emoji font
// for flags), so we draw small vector flags ourselves instead of relying on the emoji glyph.
function stripesH(colors) {
  const h = 16 / colors.length;
  return colors.map((c, i) => `<rect x="0" y="${(i * h).toFixed(2)}" width="24" height="${(h + 0.4).toFixed(2)}" fill="${c}"/>`).join('');
}
function stripesV(colors) {
  const w = 24 / colors.length;
  return colors.map((c, i) => `<rect x="${(i * w).toFixed(2)}" y="0" width="${(w + 0.4).toFixed(2)}" height="16" fill="${c}"/>`).join('');
}
function nordicCross(bg, cross) {
  return `<rect width="24" height="16" fill="${bg}"/><rect x="7" width="3" height="16" fill="${cross}"/><rect y="6.5" width="24" height="3" fill="${cross}"/>`;
}

const FLAGS = {
  US: `<rect width="24" height="16" fill="#B22234"/>${stripesH(['#B22234', '#fff', '#B22234', '#fff', '#B22234', '#fff', '#B22234'])}<rect width="10" height="8.6" fill="#3C3B6E"/>`,
  GB: `<rect width="24" height="16" fill="#012169"/><path d="M0 0L24 16M24 0L0 16" stroke="#fff" stroke-width="3"/><path d="M0 0L24 16M24 0L0 16" stroke="#C8102E" stroke-width="1.3"/><rect x="9.5" width="5" height="16" fill="#fff"/><rect y="5.5" width="24" height="5" fill="#fff"/><rect x="10.4" width="3.2" height="16" fill="#C8102E"/><rect y="6.4" width="24" height="3.2" fill="#C8102E"/>`,
  BR: `<rect width="24" height="16" fill="#009C3B"/><polygon points="12,2 22,8 12,14 2,8" fill="#FFDF00"/><circle cx="12" cy="8" r="3.4" fill="#002776"/>`,
  PT: `<rect width="24" height="16" fill="#DA291C"/><rect width="9.6" height="16" fill="#046A38"/><circle cx="9.6" cy="8" r="2.8" fill="#FFCC00"/>`,
  ES: `<rect width="24" height="16" fill="#AA151B"/><rect y="4" width="24" height="8" fill="#F1BF00"/>`,
  FR: stripesV(['#0055A4', '#fff', '#EF4135']),
  DE: stripesH(['#000', '#DD0000', '#FFCE00']),
  IT: stripesV(['#009246', '#fff', '#CE2B37']),
  JP: `<rect width="24" height="16" fill="#fff"/><circle cx="12" cy="8" r="4.6" fill="#BC002D"/>`,
  KR: `<rect width="24" height="16" fill="#fff"/><circle cx="12" cy="8" r="4" fill="#C60C30"/><path d="M12 4a4 4 0 010 8 2 2 0 010-4 2 2 0 000-4" fill="#003478"/>`,
  CN: `<rect width="24" height="16" fill="#DE2910"/><polygon points="5,3 6,6 3,4.2 7,4.2 4,6" fill="#FFDE00"/>`,
  TW: `<rect width="24" height="16" fill="#FE0000"/><rect width="12" height="8" fill="#000095"/><circle cx="6" cy="4" r="2.4" fill="#fff"/>`,
  RU: stripesH(['#fff', '#0039A6', '#D52B1E']),
  SA: `<rect width="24" height="16" fill="#006C35"/>`,
  NL: stripesH(['#AE1C28', '#fff', '#21468B']),
  PL: stripesH(['#fff', '#DC143C']),
  SE: nordicCross('#006AA7', '#FECC00'),
  DK: nordicCross('#C60C30', '#fff'),
  FI: nordicCross('#fff', '#003580'),
  NO: `<rect width="24" height="16" fill="#BA0C2F"/><rect x="7" width="3" height="16" fill="#fff"/><rect y="6.5" width="24" height="3" fill="#fff"/><rect x="7.8" width="1.4" height="16" fill="#00205B"/><rect y="7.3" width="24" height="1.4" fill="#00205B"/>`,
  TH: stripesH(['#A51931', '#fff', '#2D2A4A', '#fff', '#A51931']),
  VN: `<rect width="24" height="16" fill="#DA251D"/><polygon points="12,3 13.2,6.6 17,6.6 13.9,8.8 15,12.4 12,10.2 9,12.4 10.1,8.8 7,6.6 10.8,6.6" fill="#FFFF00"/>`,
  TR: `<rect width="24" height="16" fill="#E30A17"/><circle cx="9" cy="8" r="3.4" fill="#fff"/><circle cx="10.2" cy="8" r="2.8" fill="#E30A17"/><polygon points="13.5,8 15.5,7.3 14.3,9 14.3,7 15.5,8.7" fill="#fff"/>`,
  CZ: `${stripesH(['#fff', '#D7141A'])}<polygon points="0,0 0,16 9,8" fill="#11457E"/>`,
  HU: stripesH(['#CE2939', '#fff', '#477050']),
  RO: stripesV(['#002B7F', '#FCD116', '#CE1126']),
  UA: stripesH(['#005BBB', '#FFD500']),
  GR: `${stripesH(['#0D5EAF', '#fff', '#0D5EAF', '#fff', '#0D5EAF', '#fff', '#0D5EAF', '#fff', '#0D5EAF'])}<rect width="9" height="9" fill="#0D5EAF"/><rect x="3.5" width="2" height="9" fill="#fff"/><rect y="3.5" width="9" height="2" fill="#fff"/>`,
  IL: `<rect width="24" height="16" fill="#fff"/><rect y="1.5" width="24" height="2" fill="#0038B8"/><rect y="12.5" width="24" height="2" fill="#0038B8"/><polygon points="12,5 13.7,8 10.3,8" fill="none" stroke="#0038B8" stroke-width="0.8"/><polygon points="12,11 13.7,8 10.3,8" fill="none" stroke="#0038B8" stroke-width="0.8"/>`,
  IN: `${stripesH(['#FF9933', '#fff', '#138808'])}<circle cx="12" cy="8" r="2.2" fill="none" stroke="#000080" stroke-width="0.5"/>`,
};

// Two-letter language subtag -> ISO region, used when the locale code has no explicit region (e.g. "pt", "en").
const DEFAULT_REGION = {
  en: 'GB', es: 'ES', pt: 'BR', de: 'DE', fr: 'FR', it: 'IT', ja: 'JP', ru: 'RU', ko: 'KR',
  ar: 'SA', nl: 'NL', pl: 'PL', sv: 'SE', da: 'DK', fi: 'FI', nb: 'NO', th: 'TH', vi: 'VN',
  tr: 'TR', cs: 'CZ', hu: 'HU', ro: 'RO', uk: 'UA', el: 'GR', he: 'IL', hi: 'IN',
};

const globe = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20z"/></svg>';

/** Small flag for "pt-BR" or "pt"; a globe when there is no drawing for it. Decorative: the code is always written next to it. */
export function flag(code) {
  const [language, ...rest] = (code || '').split('-');
  const region = rest.at(-1)?.toUpperCase();
  const body = FLAGS[region] ?? FLAGS[DEFAULT_REGION[language.toLowerCase()]];
  return body && (!region || FLAGS[region]) ? `<svg class="flag-icon" viewBox="0 0 24 16" width="20" height="14" aria-hidden="true">${body}</svg>` : globe;
}

const names = new Intl.DisplayNames(['en'], { type: 'language', languageDisplay: 'standard' });

/** "Portuguese (Brazil)" for "pt-BR". Falls back to the code when the browser does not know it. */
export function languageName(code) {
  try { return LANGUAGES.find(([c]) => c === code)?.[1] ?? names.of(code); }
  catch { return code; }
}
