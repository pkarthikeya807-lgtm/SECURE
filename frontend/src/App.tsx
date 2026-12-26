import React from 'react';
import { Loader2 } from 'lucide-react';
import { MatrixProvider, useMatrix } from './context/MatrixContext';
import { BrandMark } from './components/BrandMark';
import { LoginScreen } from './components/LoginScreen';
import { ChatWorkspace } from './components/ChatWorkspace';

const AppShell: React.FC = () => {
  const { authStatus, config } = useMatrix();

  if (authStatus === 'initializing') {
    return (
      <div className="ops-ambient-glow flex h-full w-full flex-col items-center justify-center gap-4 text-center">
        <BrandMark size={64} />
        <h1 className="text-lg font-semibold text-ink">{config.appName}</h1>
        <div className="flex items-center gap-2 text-xs text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin text-accent" />
          <span>Starting encrypted workspace…</span>
        </div>
      </div>
    );
  }

  if (authStatus !== 'ready') {
    return <LoginScreen />;
  }

  return <ChatWorkspace />;
};

export const App: React.FC = () => (
  <MatrixProvider>
    <AppShell />
  </MatrixProvider>
);

export default App;
