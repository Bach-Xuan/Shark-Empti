'use client';

import { createContext, useContext } from 'react';

// Reconnect listeners after a suspended tab renews an expired grant without
// remounting active quizzes, editors or other local learning state.
export const SessionRevision = createContext(0);
export const useSessionRevision = () => useContext(SessionRevision);
