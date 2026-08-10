import { useMemo } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { ApolloProvider } from '@apollo/client';
import { useAuth, AuthProvider } from './AuthContext';
import { createApolloClient } from './apollo';
import { Layout } from './components/Layout';
import { WorkflowList } from './pages/WorkflowList';
import { WorkflowBuilder } from './pages/WorkflowBuilder';
import { LiveRunView } from './pages/LiveRunView';
import { useAccessToken, useSignOut } from '@nhost/react';
import './index.css';

const AppContent = () => {
  const { activeUser } = useAuth();
  const accessToken = useAccessToken();
  const { signOut } = useSignOut();
  
  // Re-create Apollo client whenever the JWT changes
  const client = useMemo(() => createApolloClient(accessToken ?? undefined), [accessToken]);

  if (!activeUser) return null;

  return (
    <ApolloProvider client={client}>
      <BrowserRouter>
        <Layout>
          <div style={{ marginBottom: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
             <div style={{ color: 'var(--success)' }}>
               ✓ Authenticated securely via Nhost JWT
             </div>
             <button className="outline" onClick={() => signOut()}>Sign Out</button>
          </div>
          <Routes>
            <Route path="/" element={<WorkflowList />} />
            <Route path="/workflows/:id/edit" element={<WorkflowBuilder />} />
            <Route path="/runs/:id" element={<LiveRunView />} />
          </Routes>
        </Layout>
      </BrowserRouter>
    </ApolloProvider>
  );
};

function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}

export default App;
