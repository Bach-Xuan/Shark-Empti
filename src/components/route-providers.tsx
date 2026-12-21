'use client';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { ErrorBoundary } from './error-boundary';

// Render the destination in the first HTML. Optional widgets can stream independently.
const Firebase = dynamic(() => import('@/firebase/client-provider').then(module => module.FirebaseClientProvider));
const Toaster = dynamic(() => import('./ui/toaster').then(module => module.Toaster), { loading: () => null });
const FocusTrackerWidget = dynamic(() => import('./focus-tracker-widget'), { loading: () => null });

/** Public information and ordinary 404s do not initialize Auth, Firestore or camera UI. */
export function RouteProviders({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const application = ['/', '/login', '/register', '/profile', '/forum', '/arena', '/moderation', '/account/data'].includes(pathname) || /^\/(?:forum|arena)\/[^/]+\/?$/.test(pathname);
  if (!application) return children;
  return <Firebase requireServiceConsent={pathname !== '/account/data'}>
    {children}<Toaster />
    {!['/login', '/register', '/account/data'].includes(pathname) && <ErrorBoundary><FocusTrackerWidget /></ErrorBoundary>}
  </Firebase>;
}
