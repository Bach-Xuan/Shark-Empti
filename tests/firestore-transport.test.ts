import { expect, it } from 'vitest';
import { firestoreTransportSettings } from '@/firebase/firestore-transport';

// Only product tokens affect transport selection. iPad may request a desktop site.
const webkitAgents = [
  'Macintosh AppleWebKit/ Safari/',
  'Macintosh AppleWebKit/ CriOS/ Safari/',
  ...['iPhone', 'iPad'].flatMap(device =>
    ['Version/', 'CriOS/', 'FxiOS/'].map(app => `${device} AppleWebKit/ ${app} Mobile Safari/`)),
];

it.each(webkitAgents)('uses complete watch responses on WebKit (%s)', userAgent => {
  expect(firestoreTransportSettings(userAgent)).toEqual({ experimentalForceLongPolling: true, experimentalAutoDetectLongPolling: false,
    experimentalLongPollingOptions: { timeoutSeconds: 5 } });
});
it.each([
  'AppleWebKit/ Chrome/ Safari/',
  'AppleWebKit/ Chromium/ Safari/',
  'Gecko/ Firefox/',
  '',
])('retains native defaults for Chromium, Gecko and server initialization', userAgent => {
  expect(firestoreTransportSettings(userAgent)).toEqual({});
});
