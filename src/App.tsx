import React from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { motion } from 'motion/react';
import { AppProvider } from './context/AppContext';
import { AudioProvider } from './context/AudioContext';
import {
  MotionPreferencesProvider,
  useReducedMotionPref,
} from './context/MotionPreferencesContext';
import { MascotProvider } from './context/MascotContext';
import { RewardProvider } from './context/RewardContext';
import { EASINGS } from './lib/motion';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Layout } from './components/Layout';
import { MascotCompanion } from './components/mascot/MascotCompanion';
import { DashboardPage } from './pages/DashboardPage';
import { LobbyPage } from './pages/LobbyPage';
import { DrivePage } from './pages/DrivePage';
import { ViewerPage } from './pages/ViewerPage';
import { ShopPage } from './pages/ShopPage';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { LmsIntegrationPage } from './pages/LmsIntegrationPage';
import { ArenaPage } from './pages/ArenaPage';
import { LandingPage } from './pages/LandingPage';
import { SettingsPage } from './pages/SettingsPage';
import { StudyRoomPage } from './pages/StudyRoomPage';
import { StatsPage } from './pages/StatsPage';
import { CalendarPage } from './pages/CalendarPage';
import { PrivacyPage } from './pages/PrivacyPage';

function AnimatedRoutes() {
  const location = useLocation();
  const reducedMotion = useReducedMotionPref();

  return (
    <motion.div
      key={location.pathname}
      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: reducedMotion ? 0.12 : 0.2,
        ease: EASINGS.easeOut,
      }}
      style={{ willChange: 'transform, opacity' }}
    >
      <Routes location={location}>
        <Route path="/" element={<LandingPage />} />
        <Route path="/app" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/lobby" element={<LobbyPage />} />
        <Route path="/drive" element={<DrivePage />} />
        <Route path="/arena" element={<ArenaPage />} />
        <Route
          path="/viewer/:fileId"
          element={
            <ErrorBoundary>
              <ViewerPage />
            </ErrorBoundary>
          }
        />
        <Route path="/shop" element={<ShopPage />} />
        <Route path="/rooms" element={<StudyRoomPage />} />
        <Route path="/stats" element={<StatsPage />} />
        <Route path="/calendar" element={<CalendarPage />} />
        <Route path="/leaderboard" element={<LeaderboardPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/integrations/lms" element={<LmsIntegrationPage />} />
        <Route path="/spectrum" element={<LmsIntegrationPage />} />
        <Route path="/privasi" element={<PrivacyPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </motion.div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MotionPreferencesProvider>
        <AppProvider>
          <AudioProvider>
            <BrowserRouter>
              <MascotProvider>
                <RewardProvider>
                  <Layout>
                    <AnimatedRoutes />
                  </Layout>
                  {/* Mounted outside <Routes> / <AnimatePresence> so Frogy stays alive across pages */}
                  <MascotCompanion />
                </RewardProvider>
              </MascotProvider>
            </BrowserRouter>
          </AudioProvider>
        </AppProvider>
      </MotionPreferencesProvider>
    </ErrorBoundary>
  );
}
