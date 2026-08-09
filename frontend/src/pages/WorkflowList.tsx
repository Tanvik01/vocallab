import React, { useState } from 'react';
import { useQuery, useMutation, gql } from '@apollo/client';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import { Play, Settings, Plus, Activity } from 'lucide-react';

const GET_WORKFLOWS = gql`
  query GetWorkflows($orgId: uuid!) {
    workflows(where: { org_id: { _eq: $orgId } }, order_by: { created_at: desc }) {
      id
      name
      runs(order_by: { created_at: desc }, limit: 1) {
        id
        status
        created_at
      }
    }
  }
`;

const TRIGGER_RUN = gql`
  mutation TriggerRun($workflowId: uuid!) {
    triggerWorkflowRun(workflow_id: $workflowId) {
      workflow_run_id
      status
    }
  }
`;

export const WorkflowList = () => {
  const { activeUser } = useAuth();
  const navigate = useNavigate();
  const { data, loading, refetch } = useQuery(GET_WORKFLOWS, {
    variables: { orgId: activeUser.orgId },
    fetchPolicy: 'network-only' // Ensure fresh data on navigation
  });
  
  const [triggerRun] = useMutation(TRIGGER_RUN);
  const [error, setError] = useState<string | null>(null);

  if (loading) return <div>Loading workflows...</div>;

  const handleRun = async (workflowId: string) => {
    try {
      setError(null);
      const res = await triggerRun({ variables: { workflowId } });
      const runId = res.data.triggerWorkflowRun.workflow_run_id;
      // Navigate immediately to the live run view
      navigate(`/runs/${runId}`);
    } catch (err: any) {
      setError(err.message || 'Failed to trigger run');
    }
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 40 }}>
        <h2>Workflows</h2>
        {activeUser.role !== 'viewer' && (
          <button className="primary">
            <Plus size={16} /> New Workflow
          </button>
        )}
      </div>

      {error && (
        <div style={{ padding: 16, background: 'rgba(210, 94, 94, 0.1)', color: 'var(--danger)', border: '1px solid var(--danger)', borderRadius: 8, marginBottom: 20 }}>
          {error}
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {data?.workflows.map((wf: any) => (
          <div key={wf.id} className="glass-panel" style={{ padding: 20, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <h3 style={{ marginBottom: 4 }}>{wf.name}</h3>
              <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                {wf.runs.length > 0 ? `Last run: ${wf.runs[0].status}` : 'No runs yet'}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 12 }}>
              <Link to={`/workflows/${wf.id}/edit`}>
                <button className="outline">
                  <Settings size={16} /> Edit
                </button>
              </Link>
              
              {/* Hide Run button entirely for viewers */}
              {activeUser.role !== 'viewer' && (
                <button className="primary" onClick={() => handleRun(wf.id)}>
                  <Play size={16} /> Run
                </button>
              )}
              
              {wf.runs.length > 0 && (
                <Link to={`/runs/${wf.runs[0].id}`}>
                  <button className="outline" style={{ borderStyle: 'dashed' }}>
                    <Activity size={16} /> View Latest
                  </button>
                </Link>
              )}
            </div>
          </div>
        ))}
        {data?.workflows.length === 0 && (
          <div style={{ textAlign: 'center', padding: 40, color: 'var(--text-secondary)' }}>
            No workflows found for this organization.
          </div>
        )}
      </div>
    </div>
  );
};
