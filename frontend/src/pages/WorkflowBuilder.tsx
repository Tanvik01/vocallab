import React, { useState } from 'react';
import { useQuery, useMutation, gql } from '@apollo/client';
import { useParams, Link } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import { ArrowLeft, ArrowUp, ArrowDown, Plus, Trash2, Save } from 'lucide-react';

const GET_WORKFLOW = gql`
  query GetWorkflow($id: uuid!) {
    workflows_by_pk(id: $id) {
      id
      name
      steps(order_by: { position: asc }) {
        id
        position
        type
        config
      }
      triggers {
        id
        type
        config
      }
    }
  }
`;

const UPDATE_STEP_POSITIONS = gql`
  mutation UpdatePositions($id1: uuid!, $pos1: Int!, $id2: uuid!, $pos2: Int!) {
    update1: update_workflow_steps_by_pk(pk_columns: {id: $id1}, _set: {position: $pos1}) { id }
    update2: update_workflow_steps_by_pk(pk_columns: {id: $id2}, _set: {position: $pos2}) { id }
  }
`;

const INSERT_STEP = gql`
  mutation InsertStep($workflowId: uuid!, $type: String!, $position: Int!, $config: jsonb!) {
    insert_workflow_steps_one(object: { workflow_id: $workflowId, type: $type, position: $position, config: $config }) { id }
  }
`;

const DELETE_STEP = gql`
  mutation DeleteStep($id: uuid!) {
    delete_workflow_steps_by_pk(id: $id) { id }
  }
`;

const UPDATE_STEP_CONFIG = gql`
  mutation UpdateStepConfig($id: uuid!, $config: jsonb!) {
    update_workflow_steps_by_pk(pk_columns: {id: $id}, _set: {config: $config}) { id }
  }
`;

export const WorkflowBuilder = () => {
  const { id } = useParams();
  const { activeUser } = useAuth();
  
  const { data, loading, refetch } = useQuery(GET_WORKFLOW, { variables: { id } });
  
  const [updatePositions] = useMutation(UPDATE_STEP_POSITIONS);
  const [insertStep] = useMutation(INSERT_STEP);
  const [deleteStep] = useMutation(DELETE_STEP);
  const [updateConfig] = useMutation(UPDATE_STEP_CONFIG);
  
  const [error, setError] = useState<string | null>(null);

  if (loading) return <div>Loading builder...</div>;
  const workflow = data?.workflows_by_pk;
  if (!workflow) return <div>Not found</div>;

  const steps = workflow.steps;

  const handleMove = async (index: number, direction: 'up' | 'down') => {
    if (activeUser.role === 'viewer') return;
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= steps.length) return;

    try {
      setError(null);
      await updatePositions({
        variables: {
          id1: steps[index].id, pos1: steps[targetIndex].position,
          id2: steps[targetIndex].id, pos2: steps[index].position
        }
      });
      refetch();
    } catch (err: any) {
      setError(err.message || 'Permission denied. Ensure you are an owner/editor.');
    }
  };

  const handleAddStep = async (type: string) => {
    try {
      setError(null);
      const position = steps.length > 0 ? steps[steps.length - 1].position + 1 : 0;
      await insertStep({
        variables: {
          workflowId: id,
          type,
          position,
          config: type === 'http_request' ? { url: 'https://api.example.com', method: 'GET' } : {}
        }
      });
      refetch();
    } catch (err: any) {
      setError(err.message || 'Permission denied.');
    }
  };

  const handleDelete = async (stepId: string) => {
    try {
      setError(null);
      await deleteStep({ variables: { id: stepId } });
      refetch();
    } catch (err: any) {
      setError(err.message || 'Permission denied.');
    }
  };

  const handleConfigChange = async (stepId: string, newConfig: any) => {
    try {
      setError(null);
      await updateConfig({ variables: { id: stepId, config: newConfig } });
      refetch();
    } catch (err: any) {
      setError(err.message || 'Permission denied.');
    }
  };

  return (
    <div>
      <Link to="/" style={{ color: 'var(--text-secondary)', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 6, marginBottom: 20 }}>
        <ArrowLeft size={16} /> Back to Workflows
      </Link>
      
      <h2 style={{ marginBottom: 40 }}>Builder: {workflow.name}</h2>

      {error && (
        <div style={{ padding: 16, background: 'rgba(210, 94, 94, 0.1)', color: 'var(--danger)', border: '1px solid var(--danger)', borderRadius: 8, marginBottom: 20 }}>
          {error}
        </div>
      )}

      <div style={{ display: 'flex', gap: 40 }}>
        {/* Step List */}
        <div style={{ flex: 2, display: 'flex', flexDirection: 'column', gap: 16 }}>
          {steps.map((step: any, idx: number) => (
            <div key={step.id} className="glass-panel" style={{ padding: 20, display: 'flex', gap: 16 }}>
              {/* Controls */}
              {activeUser.role !== 'viewer' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, justifyContent: 'center' }}>
                  <button className="outline" style={{ padding: 4 }} disabled={idx === 0} onClick={() => handleMove(idx, 'up')}>
                    <ArrowUp size={16} />
                  </button>
                  <button className="outline" style={{ padding: 4 }} disabled={idx === steps.length - 1} onClick={() => handleMove(idx, 'down')}>
                    <ArrowDown size={16} />
                  </button>
                </div>
              )}
              
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
                  <h4 style={{ textTransform: 'capitalize' }}>{step.position}. {step.type.replace('_', ' ')}</h4>
                  {activeUser.role !== 'viewer' && (
                    <button className="outline" style={{ padding: '4px 8px', color: 'var(--danger)', borderColor: 'var(--danger)' }} onClick={() => handleDelete(step.id)}>
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
                
                {/* Dynamic Forms */}
                {step.type === 'http_request' && (
                   <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                     <input 
                       type="text" 
                       defaultValue={step.config.url}
                       onBlur={e => handleConfigChange(step.id, { ...step.config, url: e.target.value })}
                       disabled={activeUser.role === 'viewer'}
                       placeholder="https://..."
                     />
                   </div>
                )}
                {step.type === 'conditional_branch' && (
                   <div style={{ display: 'flex', gap: 10 }}>
                     <input 
                       type="text" 
                       defaultValue={step.config.condition}
                       onBlur={e => handleConfigChange(step.id, { ...step.config, condition: e.target.value })}
                       disabled={activeUser.role === 'viewer'}
                       placeholder="{{steps[0].output.status}} === 200"
                       style={{ flex: 1 }}
                     />
                     <input 
                       type="number" 
                       defaultValue={step.config.true_step_position}
                       onBlur={e => handleConfigChange(step.id, { ...step.config, true_step_position: parseInt(e.target.value) })}
                       disabled={activeUser.role === 'viewer'}
                       placeholder="True Position"
                       style={{ width: 120 }}
                     />
                     <input 
                       type="number" 
                       defaultValue={step.config.false_step_position}
                       onBlur={e => handleConfigChange(step.id, { ...step.config, false_step_position: parseInt(e.target.value) })}
                       disabled={activeUser.role === 'viewer'}
                       placeholder="False Position"
                       style={{ width: 120 }}
                     />
                   </div>
                )}
                {/* Fallback JSON config for others */}
                {['llm_call', 'db_write', 'notify'].includes(step.type) && (
                   <textarea 
                     rows={3} 
                     style={{ width: '100%', resize: 'vertical' }}
                     defaultValue={JSON.stringify(step.config, null, 2)}
                     onBlur={e => {
                        try { handleConfigChange(step.id, JSON.parse(e.target.value)); } 
                        catch { /* Ignore invalid JSON */ }
                     }}
                     disabled={activeUser.role === 'viewer'}
                   />
                )}
              </div>
            </div>
          ))}
          
          {/* Add Step */}
          {activeUser.role !== 'viewer' && (
            <div className="glass-panel" style={{ padding: 20, display: 'flex', gap: 10, alignItems: 'center', borderStyle: 'dashed' }}>
              <select id="newStepType" style={{ flex: 1 }}>
                <option value="http_request">HTTP Request</option>
                <option value="llm_call">LLM Call</option>
                <option value="conditional_branch">Conditional Branch</option>
                <option value="notify">Notify (Email)</option>
                <option value="approval_gate">Approval Gate</option>
                {/* Editor cannot add db_write, we hide it from UI natively, but backend enforces it regardless */}
                {activeUser.role === 'owner' && <option value="db_write">DB Write (Privileged)</option>}
              </select>
              <button className="primary" onClick={() => {
                const el = document.getElementById('newStepType') as HTMLSelectElement;
                handleAddStep(el.value);
              }}>
                <Plus size={16} /> Add Step
              </button>
            </div>
          )}
        </div>

        {/* Triggers Panel */}
        <div style={{ flex: 1 }}>
          <div className="glass-panel" style={{ padding: 24 }}>
            <h3 style={{ marginBottom: 20 }}>Workflow Trigger</h3>
            {workflow.triggers.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ fontSize: 13, color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Active Trigger</div>
                <div style={{ padding: 12, background: 'rgba(0,0,0,0.2)', borderRadius: 8 }}>
                   <strong>{workflow.triggers[0].type}</strong>
                   <pre style={{ fontSize: 11, marginTop: 8, color: 'var(--text-secondary)' }}>
                     {JSON.stringify(workflow.triggers[0].config, null, 2)}
                   </pre>
                </div>
              </div>
            ) : (
              <div style={{ fontSize: 14, color: 'var(--text-secondary)' }}>No triggers configured. Defaults to manual invocation.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
