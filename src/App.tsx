import React, { useCallback, useEffect, useState } from 'react';
import { MotionConfig } from 'framer-motion';
import { UniverseProvider, useUniverse } from './hooks/useUniverse';
import { AppShell } from './components/shell/AppShell';
import { HomePage } from './pages/HomePage';
import { GardenPage } from './pages/GardenPage';
import { PlannerPage } from './pages/PlannerPage';
import { HealthPage } from './pages/HealthPage';
import { JournalPage } from './pages/JournalPage';
import { GoalsPage } from './pages/GoalsPage';
import { VisionPage } from './pages/VisionPage';
import { ForestPage } from './pages/ForestPage';
import { FinancePage } from './pages/FinancePage';
import { LearningPage } from './pages/LearningPage';
import { CareerPage } from './pages/CareerPage';
import { PeacePage } from './pages/PeacePage';
import { MemoriesPage } from './pages/MemoriesPage';
import { GrowthPage } from './pages/GrowthPage';
import { CalendarPage } from './pages/CalendarPage';
import { SettingsPage } from './pages/SettingsPage';
import { AuthProvider, useAuth } from './auth/AuthContext';
import {
  AuthLoadingScreen,
  AuthScreen,
  AuthUnreachableScreen,
} from './components/auth/AuthScreen';
import { createApiRepository, type ApiRepository } from './services/apiRepository';
import { ApiError, type WorkspaceResponse } from './services/apiClient';
import { BrandMark } from './components/brand/BrandMark';

function UniverseRouter() {
  const { route, state } = useUniverse();

  const renderPage = () => {
    switch (route) {
      case 'home':
        return <HomePage />;
      case 'garden':
        return <GardenPage />;
      case 'planner':
        return <PlannerPage />;
      case 'health':
        return <HealthPage />;
      case 'journal':
        return <JournalPage />;
      case 'goals':
        return <GoalsPage />;
      case 'vision':
        return <VisionPage />;
      case 'forest':
        return <ForestPage />;
      case 'finance':
        return <FinancePage />;
      case 'learning':
        return <LearningPage />;
      case 'career':
        return <CareerPage />;
      case 'peace':
        return <PeacePage />;
      case 'memories':
        return <MemoriesPage />;
      case 'growth':
        return <GrowthPage />;
      case 'calendar':
        return <CalendarPage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <HomePage />;
    }
  };

  return (
    <MotionConfig reducedMotion={state.settings.reducedMotion ? 'always' : 'user'}>
      <AppShell>{renderPage()}</AppShell>
    </MotionConfig>
  );
}

function WorkspaceLoadingScreen() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-cloud-canvas text-midnight dark:bg-[#141326] dark:text-[#F0EDF6]">
      <div className="text-center space-y-2">
        <BrandMark className="w-12 h-12 mx-auto" />
        <p className="font-serif-display text-2xl">Day of Hakku Mari</p>
        <p className="text-xs text-ink-muted dark:text-[#C3BFD4]">Loading your workspace…</p>
      </div>
    </div>
  );
}

function WorkspaceLoadErrorScreen({
  error,
  onRetry,
}: {
  error: string;
  onRetry: () => void;
}) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-cloud-canvas text-midnight dark:bg-[#141326] dark:text-[#F0EDF6] px-4">
      <div className="w-full max-w-md rounded-2xl border border-mist-rose-deep/45 bg-cloud-surface p-7 text-center space-y-4 dark:border-[#D8A9BD]/45 dark:bg-[#1F1E37]">
        <p className="font-mono text-[10px] tracking-[0.18em] uppercase text-dream-lavender-deep dark:text-[#9DBCD0]">
          Workspace unavailable
        </p>
        <h1 className="font-serif-display text-2xl">Unable to load your workspace</h1>
        <p role="alert" className="text-sm text-ink-muted dark:text-[#C3BFD4] leading-relaxed">
          {error}
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="rounded-lg bg-midnight text-cloud-surface px-4 py-2.5 text-sm font-medium hover:opacity-90 cursor-pointer dark:bg-[#9DBCD0] dark:text-[#141326]"
        >
          Retry loading workspace
        </button>
      </div>
    </div>
  );
}

function WorkspaceGate() {
  const { user, markSessionExpired } = useAuth();
  const [repository] = useState<ApiRepository>(() => createApiRepository());
  const [snapshot, setSnapshot] = useState<WorkspaceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setSnapshot(null);

    void repository
      .loadWorkspace(user?.id)
      .then((response) => {
        if (cancelled) return;
        setSnapshot(response);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          markSessionExpired();
          return;
        }
        const message =
          err instanceof Error && err.message
            ? err.message
            : 'The workspace server could not be reached. Your local data was not loaded or uploaded as a fallback.';
        setError(message);
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [repository, user?.id, markSessionExpired, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  if (loading) return <WorkspaceLoadingScreen />;
  if (error || !snapshot) {
    return (
      <WorkspaceLoadErrorScreen
        error={
          error ??
          'The workspace server returned no data. No local data was substituted.'
        }
        onRetry={retry}
      />
    );
  }

  return (
    <UniverseProvider
      initialState={snapshot.state}
      initialTodayKey={snapshot.todayKey}
      initialRevision={snapshot.revision}
      initialUpdatedAt={snapshot.updatedAt}
      repository={repository}
      onSessionExpired={markSessionExpired}
    >
      <UniverseRouter />
    </UniverseProvider>
  );
}

function AuthGate() {
  const { phase, error, refreshStatus } = useAuth();

  if (phase === 'loading') return <AuthLoadingScreen />;
  if (phase === 'unreachable') {
    return (
      <AuthUnreachableScreen
        error={error}
        onRetry={() => void refreshStatus()}
      />
    );
  }
  if (phase === 'setup' || phase === 'login') return <AuthScreen />;
  return <WorkspaceGate />;
}

export default function App() {
  return (
    <AuthProvider>
      <AuthGate />
    </AuthProvider>
  );
}
