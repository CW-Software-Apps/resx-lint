// Light or dark. Without a saved choice the page follows the system. index.html applies the saved choice before the
// first paint, with the same storage name.
const STORAGE = 'resx-lint-theme';
const systemDark = matchMedia('(prefers-color-scheme: dark)');

/** 'system', 'light' or 'dark'. */
export const theme = () => localStorage.getItem(STORAGE) ?? 'system';
export const isDark = () => theme() === 'system' ? systemDark.matches : theme() === 'dark';

export function setTheme(choice) {
  if (choice === 'system') {
    localStorage.removeItem(STORAGE);
    delete document.documentElement.dataset.theme;
  } else {
    localStorage.setItem(STORAGE, choice);
    document.documentElement.dataset.theme = choice;
  }
  document.dispatchEvent(new Event('theme'));
}
systemDark.addEventListener('change', () => document.dispatchEvent(new Event('theme')));
