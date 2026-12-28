import { JSDOM } from 'jsdom';

// The fragment parser neither executes pages nor downloads referenced assets.
export function renderedScripts(html) {
  return Array.from(JSDOM.fragment(html).querySelectorAll('script'), script => ({
    nonce: script.getAttribute('nonce'),
    src: script.getAttribute('src'),
    type: script.getAttribute('type'),
    source: script.textContent,
  }));
}
