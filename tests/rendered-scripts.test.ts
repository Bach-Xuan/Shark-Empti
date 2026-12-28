// @vitest-environment node
import { expect, it } from 'vitest';
import { renderedScripts } from '../scripts/lib/rendered-scripts.mjs';

it('checks real script attributes regardless of case, quoting and embedded delimiters', () => {
  const scripts = renderedScripts(`<!-- <script src=ignored></script> -->
    <SCRIPT data-title="a > b" NoNcE='ok' SRC="/chunk.js"></ScRiPt>
    <sCrIpT data-nonce="ok">throw Error('must not run')</script>
    <script TYPE="application/ld+json">{"key":1}</script>`);
  expect(scripts).toEqual([
    { src: '/chunk.js', nonce: 'ok', type: null, source: '' },
    { src: null, nonce: null, type: null, source: "throw Error('must not run')" },
    { src: null, nonce: null, type: 'application/ld+json', source: '{"key":1}' },
  ]);
});
