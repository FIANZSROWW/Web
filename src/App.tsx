import React, { useState, useEffect, useCallback } from 'react';
import { OverlayView } from './components/OverlayView';
import { ViewerJoinView } from './components/ViewerJoinView';
import { AdminDashboard } from './components/AdminDashboard';
import { AdminLogin } from './components/AdminLogin';
import { Tv, Users, LayoutDashboard, LogOut } from 'lucide-react';
import type { UserProfile } from './types/queue';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { AppBackground } from './components/AppBackground';
import { ThemeCustomizerModal } from './components/ThemeCustomizerModal';
import { ThemeHeaderControls } from './components/ThemeHeaderControls';
import { supabase, signOut } from './lib/supabase';

function AppContent() {
  const { theme } = useTheme();
  const isLight = false; // chrome stays on dark frosted glass in both scenes (Malam / Fajar)

  const [currentPath, setCurrentPath] = useState<string>(
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('streamer_user_data');
      if (saved) {
        try {
          return JSON.parse(saved);
        } catch {
          return null;
        }
      }
    }
    return null;
  });
  const [sessionToken, setSessionToken] = useState<string | null>(
    typeof window !== 'undefined' ? localStorage.getItem('streamer_session_token') : null
  );
  const [authChecking, setAuthChecking] = useState<boolean>(true);

  // Sync Supabase Auth and validate session on mount
  useEffect(() => {
    let isMounted = true;

    async function syncAuth() {
      // 1. Check if Supabase client is available and has active session
      if (supabase) {
        try {
          const { data: { session } } = await supabase.auth.getSession();
          if (session?.user && isMounted) {
            const user = session.user;
            let loggedInUser: UserProfile | null = null;
            let token: string = session.access_token || `sp_${user.id}`;

            try {
              const res = await fetch('/api/auth/session', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${session.access_token}`,
                },
                body: JSON.stringify({
                  access_token: session.access_token,
                  auth_user_id: user.id,
                  email: user.email,
                  name: user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split('@')[0],
                  avatar_url: user.user_metadata?.avatar_url,
                }),
              });
              if (res.ok) {
                const data = await res.json();
                loggedInUser = data.user;
                token = data.sessionToken;
              }
            } catch (err) {
              console.warn('[Auth] Express /api/auth/session check unreachable:', err);
            }

            if (!loggedInUser) {
              loggedInUser = {
                id: user.id,
                auth_user_id: user.id,
                name: user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split('@')[0] || 'Streamer',
                email: user.email || '',
                role: 'streamer',
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
              };
            }

            if (loggedInUser && isMounted) {
              setCurrentUser(loggedInUser);
              setSessionToken(token);
              localStorage.setItem('streamer_session_token', token);
              localStorage.setItem('streamer_user_data', JSON.stringify(loggedInUser));
              setAuthChecking(false);
              return;
            }
          }
        } catch (e) {
          console.error('[Auth] Supabase session check error:', e);
        }
      }

      // 2. Fallback: Check existing session token with backend /api/auth/me
      const localToken = localStorage.getItem('streamer_session_token');
      if (localToken && isMounted) {
        try {
          const res = await fetch('/api/auth/me', {
            headers: { Authorization: `Bearer ${localToken}` },
          });
          if (res.ok) {
            const data = await res.json();
            if (isMounted) {
              setCurrentUser(data.user);
              setSessionToken(localToken);
            }
          } else {
            // Invalid or expired session
            localStorage.removeItem('streamer_session_token');
            localStorage.removeItem('streamer_user_data');
            if (isMounted) {
              setCurrentUser(null);
              setSessionToken(null);
            }
          }
        } catch {
          // Network error, retain local state
        }
      }

      if (isMounted) setAuthChecking(false);
    }

    syncAuth();

    // 3. Listen to Supabase auth state change (e.g. Email login, Sign Up, Password Reset)
    if (supabase) {
      const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event: string, session: any) => {
        if (
          (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') &&
          session?.user &&
          isMounted
        ) {
          try {
            const user = session.user;
            let loggedInUser: UserProfile | null = null;
            let token: string = session.access_token || `sp_${user.id}`;

            try {
              const res = await fetch('/api/auth/session', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${session.access_token}`,
                },
                body: JSON.stringify({
                  access_token: session.access_token,
                  auth_user_id: user.id,
                  email: user.email,
                  name: user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split('@')[0],
                  avatar_url: user.user_metadata?.avatar_url,
                }),
              });
              if (res.ok) {
                const data = await res.json();
                loggedInUser = data.user;
                token = data.sessionToken;
              }
            } catch (err) {
              console.warn('[Auth] Error syncing auth session via API:', err);
            }

            if (!loggedInUser) {
              loggedInUser = {
                id: user.id,
                auth_user_id: user.id,
                name: user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split('@')[0] || 'Streamer',
                email: user.email || '',
                role: 'streamer',
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
              };
            }

            if (loggedInUser && isMounted) {
              setCurrentUser(loggedInUser);
              setSessionToken(token);
              localStorage.setItem('streamer_session_token', token);
              localStorage.setItem('streamer_user_data', JSON.stringify(loggedInUser));
            }
          } catch (err) {
            console.error('[Auth] Error syncing auth session:', err);
          }
        } else if (event === 'SIGNED_OUT' && isMounted) {
          localStorage.removeItem('streamer_session_token');
          localStorage.removeItem('streamer_user_data');
          setCurrentUser(null);
          setSessionToken(null);
        }
      });

      return () => {
        isMounted = false;
        subscription.unsubscribe();
      };
    }

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    const handleLocationChange = () => {
      setCurrentPath(window.location.pathname);
    };

    window.addEventListener('popstate', handleLocationChange);
    return () => {
      window.removeEventListener('popstate', handleLocationChange);
    };
  }, []);

  const navigateTo = (path: string) => {
    window.history.pushState({}, '', path);
    setCurrentPath(path);
  };

  const handleLogout = useCallback(async () => {
    await signOut();
    if (sessionToken) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${sessionToken}` },
        });
      } catch {
        // Ignore logout request error
      }
    }
    localStorage.removeItem('streamer_session_token');
    localStorage.removeItem('streamer_user_data');
    setSessionToken(null);
    setCurrentUser(null);
  }, [sessionToken]);

  // 1. Overlay Route: /overlay/:token (Strictly public, no auth required, no dashboard UI, works in Incognito)
  if (currentPath.startsWith('/overlay')) {
    const rawToken = currentPath
      .replace(/^\/overlay\/?/, '')
      .split('?')[0]
      .split('/')[0]
      .trim();

    return (
      <div className="w-full min-h-screen bg-transparent overflow-hidden select-none">
        <OverlayView token={rawToken} />
      </div>
    );
  }

  // 2. Admin Dashboard & Viewer Join Routes
  const onDashboard = currentPath !== '/join';

  return (
    <div
      className={`relative min-h-[100dvh] md:h-[100dvh] p-2.5 md:p-5 font-sans antialiased ${
        isLight ? 'theme-light' : 'theme-dark'
      } text-zinc-100`}
    >
      {/* Misty landscape scenery (InkRidges) */}
      <AppBackground />
      <ThemeCustomizerModal />

      {/* The rounded frame: everything lives inside it */}
      <div className="shell-frame relative z-10 flex flex-col min-h-[calc(100dvh-1.25rem)] md:min-h-0 md:h-full">
        {/* Top bar */}
        <header className="relative z-20 shrink-0 px-4 md:px-7 py-3 border-b border-white/[0.08]">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <div className="flex items-center gap-3 min-w-0">
              <span className="relative flex h-2 w-2 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-lamp opacity-60"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-lamp"></span>
              </span>
              <span className="font-medium text-[15px] tracking-[-0.01em] text-white">Antrian 1v1</span>
              <span className="hidden lg:inline text-xs text-zinc-400">Studio overlay &amp; queue platform</span>
              {currentUser && (
                <span className="hidden md:inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-white/[0.07] text-zinc-200 border border-white/[0.1] truncate max-w-[200px]">
                  {currentUser.name}
                  {currentUser.role === 'admin' ? ' · Admin' : ''}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <nav className="flex items-center gap-0.5" aria-label="Navigasi utama">
                <button
                  onClick={() => navigateTo('/')}
                  data-active={currentPath === '/' || currentPath === '/admin'}
                  className="top-link"
                >
                  <LayoutDashboard className="w-3.5 h-3.5" />
                  <span>Dashboard</span>
                </button>

                <button
                  onClick={() => navigateTo('/join')}
                  data-active={currentPath === '/join'}
                  className="top-link"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Halaman Viewer</span>
                </button>
              </nav>

              <span className="hidden sm:block w-px h-5 bg-white/[0.12] mx-1.5" aria-hidden="true" />

              <ThemeHeaderControls compact />

              {currentUser && (
                <button
                  onClick={handleLogout}
                  title="Keluar dari akun"
                  className="icon-chip hover:!text-[#ff7a6b]"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Keluar</span>
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Main View Container */}
        <div className="relative z-10 flex-1 min-h-0 flex flex-col">
          <div
            className="flex-1 min-h-0 md:overflow-y-auto"
            style={{ display: currentPath === '/join' ? 'block' : 'none' }}
          >
            <ViewerJoinView />
          </div>
          <div
            className="flex-1 min-h-0 flex-col md:overflow-y-auto"
            style={{ display: onDashboard ? 'flex' : 'none' }}
          >
            {sessionToken && currentUser ? (
              <AdminDashboard
                user={currentUser}
                sessionToken={sessionToken}
                onLogout={handleLogout}
              />
            ) : (
              <AdminLogin
                onLoginSuccess={(user, token) => {
                  setCurrentUser(user);
                  setSessionToken(token);
                }}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AppContent />
    </ThemeProvider>
  );
}
