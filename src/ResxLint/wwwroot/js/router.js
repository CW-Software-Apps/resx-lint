// Which screen is shown. The address (#/texts) names it, so Back, Forward and reload work.
import { state } from './store.js';
import { $, moveMeters } from './ui.js';

const screens = {};
let current = null, afterShow = () => {};

/**
 * @param {string} name used in the address
 * @param {{ title: string, needsFile?: boolean, render: (root: HTMLElement) => void, leave?: () => void }} screen
 */
export const define = (name, screen) => { screens[name] = screen; };
export const currentScreen = () => current;

/** Opens a screen; opening the one already shown draws it again. */
export function go(name) {
  if (location.hash === `#/${name}`) show(); else location.hash = `#/${name}`;
}

function show() {
  let name = location.hash.slice(2);
  if (!screens[name] || (screens[name].needsFile && !state.file)) name = 'projects';
  const isFirst = current === null;

  const swap = () => {
    screens[current]?.leave?.();
    const changed = current !== name;
    current = name;
    const root = $('screen');
    root.replaceChildren();
    screens[name].render(root);
    document.title = `${screens[name].title}${state.project && name !== 'projects' ? ` · ${state.project.name}` : ''} · resx-lint`;
    afterShow();
    moveMeters();
    if (!changed || isFirst) return;
    scrollTo(0, 0);
    if (!root.contains(document.activeElement)) root.focus({ preventScroll: true }); // screen readers continue from the new content
  };
  // The first screen just appears: there is nothing to come from.
  if (isFirst || !document.startViewTransition) swap(); else document.startViewTransition(swap);
}

export function startRouter(onShow) {
  afterShow = onShow;
  addEventListener('hashchange', show);
  show();
}
