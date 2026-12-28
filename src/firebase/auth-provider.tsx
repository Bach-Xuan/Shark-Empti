'use client';

import { SessionRevision } from './session-revision';
import { FirebaseErrorListener } from '@/components/firebase-error-listener';
import type { FirebaseApp } from 'firebase/app';
import { Auth,onAuthStateChanged,signOut,type User } from 'firebase/auth';
import Link from 'next/link';
import type { Firestore } from 'firebase/firestore';
import React,{ createContext,useContext,useEffect,useMemo,useState,useRef } from 'react';
import { useAppPreferences } from '@/components/app-preferences';
import { RouteSkeleton } from '@/components/route-skeleton';
import { publicMessages } from '@/lib/i18n/public';
import { pruneDraftsForOwner } from '@/lib/draft-storage';

type ConsentComponent = typeof import('@/components/service-consent')['ServiceConsent'];
const loadFirestore = () => import('./firestore-client');
const loadConsent = () => import('@/components/service-consent');

export function preloadLearnerModules() {
  // The authenticated observer handles any load failure and provides the retry UI.
  return Promise.all([loadFirestore(), loadConsent()]).catch(() => undefined);
}

// This component is mounted only when ServiceConsent accepts the current user.
function ProfileSession({ user, children, onFailure }: { user: User; children: React.ReactNode; onFailure: () => void }) {
  const [generation, setGeneration] = useState(0);
  useEffect(() => {
    let active = true;
    let stop: (() => void) | undefined;
    void loadFirestore().then(({ watchLearnerSession }) => {
      if (!active) return;
      stop = watchLearnerSession(user, resume => setGeneration(value => !value || resume ? value + 1 : value), onFailure);
    }).catch(() => { if (active) onFailure(); });
    return () => { active = false; stop?.(); };
  }, [user, onFailure]);
  return generation ? <SessionRevision.Provider value={generation}>{children}</SessionRevision.Provider> : <RouteSkeleton view="setup" />;
}

interface FirebaseContextProps {
  firebaseApp: FirebaseApp;
  firestore?: Firestore;
  auth: Auth;
}

const FirebaseContext = createContext<FirebaseContextProps | undefined>(undefined);
const AuthStateContext = createContext<{ user: User | null; loading: boolean }>({ user: null, loading: true });
export const useAuthState = () => useContext(AuthStateContext);

export const FirebaseProvider: React.FC<{
  firebaseApp: FirebaseApp;
  firestore?: Firestore;
  auth: Auth;
  children: React.ReactNode;
  requireServiceConsent?: boolean;
}> = ({ firebaseApp, firestore, auth, children, requireServiceConsent = true }) => {
  const [state, setState] = useState<{ user: User | null; loading: boolean; profileError: boolean; consent?: ConsentComponent }>({ user: null, loading: true, profileError: false });
  const profileFailed = React.useCallback(() => setState(previous => ({ ...previous, loading: false, profileError: true })), []);
  const [repair, setRepair] = useState(0);
  const [authStalled, setAuthStalled] = useState(false);
  const epoch = useRef(0);
  const { lang } = useAppPreferences();
  useEffect(() => {
    const lifecycle = epoch;
    let profileTimer: ReturnType<typeof setTimeout> | undefined;
    setAuthStalled(false);
    const authTimer = setTimeout(() => setAuthStalled(true), 15000);
    const unsubscribe = onAuthStateChanged(auth, user => {
      clearTimeout(authTimer); setAuthStalled(false);
      clearTimeout(profileTimer);
      pruneDraftsForOwner(user?.uid ?? null);
      const current = ++epoch.current;
      setState({ user, loading: Boolean(user), profileError: false });
      if (!user) return;
      if (!requireServiceConsent) { setState({ user, loading: false, profileError: false }); return; }
      const timer = setTimeout(() => { if (current === epoch.current) setState({ user, loading: false, profileError: true }); }, 15000);
      profileTimer = timer;
      const prepareFirestore = loadFirestore().then(({ initializeClientFirestore }) => {
        if (current !== epoch.current) return;
        if (!firestore) initializeClientFirestore(firebaseApp);
      });
      const prepareConsent = loadConsent().then(module => {
        if (current === epoch.current) setState(previous => ({ ...previous, consent: module.ServiceConsent }));
        return module;
      });
      void Promise.all([prepareFirestore, prepareConsent]).finally(() => clearTimeout(timer)).then(
        ([, { ServiceConsent }]) => { if (current === epoch.current) setState({ user, loading: false, profileError: false, consent: ServiceConsent }); },
        () => { if (current === epoch.current) setState({ user, loading: false, profileError: true }); },
      );
    }, () => { clearTimeout(authTimer); setAuthStalled(true); epoch.current++; setState({ user: null, loading: false, profileError: false }); });
    return () => { clearTimeout(authTimer); clearTimeout(profileTimer); lifecycle.current++; unsubscribe(); };
  }, [auth, firebaseApp, firestore, repair, requireServiceConsent]);
  const services = useMemo(() => ({ firebaseApp, firestore, auth }), [firebaseApp, firestore, auth]);
  const ServiceConsent = state.consent;
  return (
    <FirebaseContext.Provider value={services}>
      <AuthStateContext.Provider value={state}>
      <FirebaseErrorListener />
      <React.Fragment key={state.user?.uid ?? 'anonymous'}>
        {authStalled ? <main className="mx-auto grid min-h-[65vh] max-w-2xl content-center gap-5 p-5"><p role="alert">{publicMessages[lang].stalled}</p><button className="service-link border-2" onClick={() => setRepair(value => value + 1)}>{publicMessages[lang].retry}</button></main> : state.user && state.loading && !ServiceConsent ? <RouteSkeleton view="setup" /> : state.user && state.profileError ? (
          <main className="min-h-screen grid place-content-center gap-4 p-6 text-center" aria-busy={state.loading}>
            <h1 className="text-xl font-bold">{lang === 'vi' ? 'Chuẩn bị tài khoản học tập' : 'Preparing your learning account'}</h1>
            <p role="status">{state.profileError
              ? (lang === 'vi' ? 'Đã đăng nhập nhưng chưa thể chuẩn bị hồ sơ. Phiên đăng nhập vẫn được giữ; hãy thử lại.' : 'You are signed in, but your profile could not be prepared. Your session is preserved; please retry.')
              : (lang === 'vi' ? 'Đang kiểm tra hồ sơ của bạn…' : 'Checking your profile…')}</p>
            {state.profileError && <button type="button" className="rounded-xl border-2 p-3 font-bold" onClick={() => setRepair(value => value + 1)}>{lang === 'vi' ? 'Thử lại' : 'Retry'}</button>}
            <button type="button" className="service-link border-2" onClick={() => { void signOut(auth).catch(() => setRepair(value => value + 1)); }}>{publicMessages[lang].signOut}</button>
            <Link className="service-link border-2" href="/account/status">{publicMessages[lang].receipt}</Link>
            <Link className="service-link border-2" href="/account/data">{publicMessages[lang].dataControls}</Link>
          </main>
        ) : state.user && requireServiceConsent ? (
          ServiceConsent ? <ServiceConsent user={state.user} preparingProfile={state.loading}>
            <ProfileSession user={state.user} onFailure={profileFailed}>{children}</ProfileSession>
          </ServiceConsent> : <RouteSkeleton view="setup" />
        ) : children}
      </React.Fragment>
      </AuthStateContext.Provider>
    </FirebaseContext.Provider>
  );
};

export const useAuthServices = () => {
  const context = useContext(FirebaseContext);
  if (!context) {
    throw new Error('useFirebase must be used within a FirebaseProvider');
  }
  return context;
};

export const useFirebaseApp = () => useAuthServices().firebaseApp;
export const useAuth = () => useAuthServices().auth;
