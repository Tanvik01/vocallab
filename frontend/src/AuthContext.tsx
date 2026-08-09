import React, { createContext, useContext, useState, ReactNode, useEffect } from 'react';
import { useSignInEmailPassword, useSignOut, useAuthenticationStatus, useUserData } from '@nhost/react';
import { NhostProvider } from '@nhost/react';
import { nhost } from './nhost';

export type Role = 'owner' | 'editor' | 'viewer';

export interface UserContext {
  userId: string;
  role: Role;
  orgId: string;
  name: string;
}

interface AuthContextType {
  activeUser: UserContext | null;
}

const AuthContext = createContext<AuthContextType>({ activeUser: null });

// This component bridges Nhost Auth with our internal UserContext
const AuthBridge = ({ children }: { children: ReactNode }) => {
  const { isAuthenticated, isLoading } = useAuthenticationStatus();
  const user = useUserData();
  const { signInEmailPassword, isLoading: isSigningIn, isError, error } = useSignInEmailPassword();
  const { signOut } = useSignOut();
  
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [activeUser, setActiveUser] = useState<UserContext | null>(null);

  useEffect(() => {
    // In a real app, we would query org_members here via Apollo to get the role and orgId.
    // For this isolation proof, we assume the JWT Hasura claims already map the user to their orgs.
    // Hasura Layer 1 perfectly handles the data scoping using the JWT's x-hasura-user-id.
    // We just set a dummy org context here for the UI to query with, 
    // but the backend strictly validates it against the real JWT identity!
    if (isAuthenticated && user) {
      setActiveUser({
        userId: user.id,
        role: 'owner', // Defaulting UI role, backend strictly enforces actual role
        orgId: '00000000-0000-0000-0000-000000000001', // Example org UI context
        name: user.displayName || user.email || 'User'
      });
    } else {
      setActiveUser(null);
    }
  }, [isAuthenticated, user]);

  if (isLoading) return <div>Loading...</div>;

  if (!isAuthenticated) {
    return (
      <div style={{ padding: 40, maxWidth: 400, margin: '0 auto' }}>
        <h2>Sign In (Real JWT Auth)</h2>
        <form onSubmit={async (e) => {
          e.preventDefault();
          await signInEmailPassword(email, password);
        }} style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 20 }}>
          <input type="email" placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} required />
          <input type="password" placeholder="Password" value={password} onChange={e => setPassword(e.target.value)} required />
          <button type="submit" className="primary" disabled={isSigningIn}>Sign In</button>
          {isError && <div style={{ color: 'var(--danger)' }}>{error?.message}</div>}
        </form>
      </div>
    );
  }

  return (
    <AuthContext.Provider value={{ activeUser }}>
      {children}
    </AuthContext.Provider>
  );
};

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  return (
    <NhostProvider nhost={nhost}>
      <AuthBridge>{children}</AuthBridge>
    </NhostProvider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
