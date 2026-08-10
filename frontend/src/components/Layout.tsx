import React from 'react';
import { useAuth } from '../AuthContext';
import { useQuery, gql } from '@apollo/client';
import { LayoutDashboard } from 'lucide-react';
import { Link } from 'react-router-dom';

const GET_QUOTA = gql`
  query GetQuota($orgId: uuid!) {
    org_monthly_usage(where: { org_id: { _eq: $orgId } }) {
      quota_limit
      quota_used
    }
  }
`;

export const Layout = ({ children }: { children: React.ReactNode }) => {
  const { activeUser } = useAuth();
  
  const { data } = useQuery(GET_QUOTA, {
    variables: { orgId: activeUser?.orgId },
    skip: !activeUser,
    pollInterval: 5000 
  });

  if (!activeUser) {
    return <div style={{ padding: 40 }}>Loading user context...</div>;
  }

  const quota = data?.org_monthly_usage[0];
  const percentUsed = quota ? Math.min((quota.quota_used / quota.quota_limit) * 100, 100) : 0;

  return (
    <div style={{ display: 'flex', minHeight: '100vh' }}>
      <aside className="glass-panel" style={{ width: 260, padding: 24, display: 'flex', flexDirection: 'column', borderRadius: 0, borderTop: 'none', borderBottom: 'none', borderLeft: 'none' }}>
        <h2 style={{ marginBottom: 40, display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 32, height: 32, background: 'var(--accent)', borderRadius: 8 }} />
          Acem Corp
        </h2>
        
        <nav style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
          <Link to="/" style={{ color: 'var(--text-primary)', textDecoration: 'none', padding: '10px 14px', background: 'var(--surface-hover)', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 10 }}>
            <LayoutDashboard size={18} />
            Workflows
          </Link>
        </nav>

        {quota && (
          <div style={{ marginBottom: 30, padding: 16, background: 'rgba(0,0,0,0.2)', borderRadius: 12 }}>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 8, display: 'flex', justifyContent: 'space-between' }}>
              <span>Monthly Usage</span>
              <span>{quota.quota_used} / {quota.quota_limit}</span>
            </div>
            <div style={{ height: 6, background: 'var(--surface-border)', borderRadius: 3, overflow: 'hidden' }}>
              <div style={{ height: '100%', background: percentUsed > 90 ? 'var(--danger)' : 'var(--accent)', width: `${percentUsed}%`, transition: 'width 0.5s ease-in-out' }} />
            </div>
          </div>
        )}
      </aside>
      
      <main style={{ flex: 1, padding: 40, overflowY: 'auto' }}>
        {children}
      </main>
    </div>
  );
};
