import React from 'react';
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

export default function App() {
  return (
    <UniverseProvider>
      <UniverseRouter />
    </UniverseProvider>
  );
}
