import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AppProvider } from './context/AppContext';
import { AudioProvider } from './context/AudioContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Layout } from './components/Layout';
import { DashboardPage } from './pages/DashboardPage';
import { LobbyPage } from './pages/LobbyPage';
import { DrivePage } from './pages/DrivePage';
import { ViewerPage } from './pages/ViewerPage';
import { ShopPage } from './pages/ShopPage';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { LmsIntegrationPage } from './pages/LmsIntegrationPage';
import { ArenaPage } from './pages/ArenaPage';

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <AudioProvider>
          <BrowserRouter>
            <Layout>
              <Routes>
                <Route path="/" element={<Navigate to="/dashboard" replace />} />
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/lobby" element={<LobbyPage />} />
                <Route path="/drive" element={<DrivePage />} />
                <Route path="/arena" element={<ArenaPage />} />
                <Route path="/viewer/:fileId" element={<ViewerPage />} />
                <Route path="/shop" element={<ShopPage />} />
                <Route path="/leaderboard" element={<LeaderboardPage />} />
                <Route path="/integrations/lms" element={<LmsIntegrationPage />} />
                <Route path="/spectrum" element={<LmsIntegrationPage />} />
                <Route path="*" element={<Navigate to="/dashboard" replace />} />
              </Routes>
            </Layout>
          </BrowserRouter>
        </AudioProvider>
      </AppProvider>
    </ErrorBoundary>
  );
}
