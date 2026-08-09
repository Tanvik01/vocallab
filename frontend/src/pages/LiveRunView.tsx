import React, { useState } from 'react';
import { useSubscription, useMutation, gql } from '@apollo/client';
import { useParams, Link } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import { CheckCircle2, Clock, XCircle, AlertCircle, ArrowLeft } from 'lucide-react';

const RUN_SUBSCRIPTION = gql`
  subscription GetLiveRun($runId: uuid!) {
    workflow_runs_by_pk(id: $runId) {
      id
      status
      started_at
      finished_at
      step_runs(order_by: { step: { position: asc } }) {
        id
        status
        output
        error
        step {
          position
          type
        }
      }
    }
  }
`;

const APPROVE_STEP = gql`
  mutation ApproveStep($stepRunId: uuid!) {
    approveStep(step_run_id: $stepRunId) {
      workflow_run_id
      status
    }
  }
`;

export const LiveRunView = () => {
  const { id } = useParams();
  const { activeUser } = useAuth();
  const { data, loading, error: subError } = useSubscription(RUN_SUBSCRIPTION, {
    variables: { runId: id }
  });
  
  const [approveStep] = useMutation(APPROVE_STEP);
  const [actionError, setActionError] = useState<string | null>(null);

  if (loading) return <div>Connecting to live run...</div>;
  if (subError) return <div>Error: {subError.message}</div>;

  const run = data?.workflow_runs_by_pk;
  if (!run) return <div>Run not found or access denied.</div>;

  const handleApprove = async (stepRunId: string) => {
    try {
      setActionError(null);
      await approveStep({ variables: { stepRunId } });
    } catch (err: any) {
      setActionError(err.message || 'Approval failed');
    }
  };

  const StatusIcon = ({ status }: { status: string }) => {
    switch (status) {
      case 'completed': return <CheckCircle2 color="var(--success)" />;
      case 'failed': return <XCircle color="var(--danger)" />;
      case 'running': return <Clock color="var(--accent)" className="spin" style={{ animation: 'spin 2s linear infinite' }} />;
      case 'awaiting_approval': return <AlertCircle color="var(--warning)" />;
      default: return <Clock color="var(--text-secondary)" />;
    }
  };

  return (
    <div>
      <style>{`@keyframes spin { 100% { transform: rotate(360deg); } }`}</style>
      <Link to="/" style={{ color: 'var(--text-secondary)', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 6, marginBottom: 20 }}>
        <ArrowLeft size={16} /> Back to Workflows
      </Link>
      
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 40 }}>
        <h2>Live Execution</h2>
        <div style={{ padding: '6px 12px', background: 'var(--surface)', borderRadius: 20, fontSize: 14, border: '1px solid var(--surface-border)' }}>
          Status: <strong style={{ textTransform: 'capitalize', color: run.status === 'failed' ? 'var(--danger)' : (run.status === 'completed' ? 'var(--success)' : 'var(--text-primary)') }}>
            {run.status}
          </strong>
        </div>
      </div>

      {actionError && (
        <div style={{ padding: 16, background: 'rgba(210, 94, 94, 0.1)', color: 'var(--danger)', border: '1px solid var(--danger)', borderRadius: 8, marginBottom: 20 }}>
          {actionError}
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {run.step_runs.map((sr: any) => (
          <div key={sr.id} className="glass-panel" style={{ padding: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <StatusIcon status={sr.status} />
                <div>
                  <h4 style={{ margin: 0, textTransform: 'capitalize' }}>Step {sr.step.position}: {sr.step.type.replace('_', ' ')}</h4>
                  <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4, textTransform: 'capitalize' }}>
                    Status: {sr.status.replace('_', ' ')}
                  </div>
                </div>
              </div>

              {/* Approval Gate UI: Hidden for viewers! */}
              {sr.status === 'awaiting_approval' && activeUser.role !== 'viewer' && (
                <button className="primary" onClick={() => handleApprove(sr.id)}>
                  Approve Execution
                </button>
              )}
            </div>
            
            {sr.output && (
              <pre style={{ marginTop: 16, padding: 12, background: 'rgba(0,0,0,0.3)', borderRadius: 8, fontSize: 12, overflowX: 'auto', border: '1px solid var(--surface-border)' }}>
                {JSON.stringify(sr.output, null, 2)}
              </pre>
            )}
            
            {sr.error && (
              <div style={{ marginTop: 16, padding: 12, background: 'rgba(210, 94, 94, 0.1)', color: 'var(--danger)', borderRadius: 8, fontSize: 13 }}>
                {sr.error}
              </div>
            )}
          </div>
        ))}
        {run.step_runs.length === 0 && (
           <div style={{ textAlign: 'center', padding: 40, color: 'var(--text-secondary)' }}>
             Waiting for execution to reach the first step...
           </div>
        )}
      </div>
    </div>
  );
};
