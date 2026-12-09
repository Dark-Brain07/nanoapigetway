'use client';
import { useState, useEffect, useCallback } from 'react';
import SplashScreen from './SplashScreen';

const SPLASH_SEEN_KEY = 'nanoapi_splash_seen';

export default function HomeWrapper({ children }: { children: React.ReactNode }) {
  const [showSplash, setShowSplash] = useState(false);

  useEffect(() => {
    try {
      const seen = sessionStorage.getItem(SPLASH_SEEN_KEY);
      if (!seen) {
        setShowSplash(true);
      }
    } catch {
      // sessionStorage unavailable; skip splash
    }
  }, []);

  const handleFinish = useCallback(() => {
    try {
      sessionStorage.setItem(SPLASH_SEEN_KEY, '1');
    } catch {
      // ignore storage errors
    }
    setShowSplash(false);
  }, []);

  return (
    <>
      {showSplash && <SplashScreen onFinish={handleFinish} />}
      <div className="transition-opacity duration-300 opacity-100">
        {children}
      </div>
    </>
  );
}
