import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import { AppProvider } from './context/AppContext';
import { AudioProvider } from './context/AudioContext';
import { FocusTimerProvider } from './context/FocusTimerContext';
import {
  MotionPreferencesProvider,
  useReducedMotionPref,
} from './context/MotionPreferencesContext';
import { RewardProvider } from './context/RewardContext';
import { MascotProvider } from './context/MascotContext';
import { FEATURE_P2 } from './lib/featureFlags';
import { Layout } from './components/Layout';
import { LandingPage } from './pages/LandingPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { DashboardPage } from './pages/DashboardPage';
import { TasksPage } from './pages/TasksPage';
import { DrivePage } from './pages/DrivePage';
import { ViewerPage } from './pages/ViewerPage';
import { LobbyPage } from './pages/LobbyPage';
import { ArenaPage } from './pages/ArenaPage';
import { LmsIntegrationPage } from './pages/LmsIntegrationPage';
import { SettingsPage } from './pages/SettingsPage';
import { StatsPage } from './pages/StatsPage';
import { SubscriptionPage } from './pages/SubscriptionPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { ShopPage } from './pages/ShopPage';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { StudyRoomPage } from './pages/StudyRoomPage';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function AppShell() {
  const reducedMotion = useReducedMotionPref();

  return (
    <MotionConfig reducedMotion={reducedMotion ? 'always' : 'never'}>
      <AppProvider>
        <AudioProvider>
          <FocusTimerProvider>
            <RewardProvider>
              <MascotProvider>
                <BrowserRouter>
                  <ScrollToTop />
                  <Layout>
                    <Routes>
                      {/* Public & Onboarding */}
                      <Route path="/" element={<LandingPage />} />
                      <Route path="/onboarding" element={<OnboardingPage />} />

                      {/* Core 5 LIT Destinations */}
                      <Route path="/dashboard" element={<DashboardPage />} />
                      <Route path="/tugas" element={<TasksPage />} />
                      <Route path="/drive" element={<DrivePage />} />
                      <Route path="/viewer/:fileId" element={<ViewerPage />} />
                      <Route path="/lobby" element={<LobbyPage />} />
                      <Route path="/arena" element={<ArenaPage />} />

                      {/* Secondary Destinations (Avatar Menu) */}
                      <Route path="/settings" element={<SettingsPage />} />
                      <Route path="/integrations/lms" element={<LmsIntegrationPage />} />
                      <Route path="/spectrum" element={<LmsIntegrationPage />} />
                      <Route path="/stats" element={<StatsPage />} />
                      <Route path="/langganan" element={<SubscriptionPage />} />
                      <Route path="/privasi" element={<PrivacyPage />} />
                      <Route path="/syarat" element={<PrivacyPage />} />

                      {/* Legacy redirects */}
                      <Route path="/calendar" element={<Navigate to="/tugas" replace />} />
                      <Route path="/privacy" element={<Navigate to="/privasi" replace />} />

                      {/* P2 Routes gated behind FEATURE_P2 */}
                      <Route
                        path="/shop"
                        element={FEATURE_P2 ? <ShopPage /> : <Navigate to="/dashboard" replace />}
                      />
                      <Route
                        path="/leaderboard"
                        element={
                          FEATURE_P2 ? <LeaderboardPage /> : <Navigate to="/dashboard" replace />
                        }
                      />
                      <Route
                        path="/rooms"
                        element={
                          FEATURE_P2 ? <StudyRoomPage /> : <Navigate to="/dashboard" replace />
                        }
                      />
                      <Route
                        path="/rooms/:roomId"
                        element={
                          FEATURE_P2 ? <StudyRoomPage /> : <Navigate to="/dashboard" replace />
                        }
                      />

                      <Route path="*" element={<Navigate to="/dashboard" replace />} />
                    </Routes>
                  </Layout>
                </BrowserRouter>
              </MascotProvider>
            </RewardProvider>
          </FocusTimerProvider>
        </AudioProvider>
      </AppProvider>
    </MotionConfig>
  );
}

export default function App() {
  return (
    <MotionPreferencesProvider>
      <AppShell />
    </MotionPreferencesProvider>
  );
}
