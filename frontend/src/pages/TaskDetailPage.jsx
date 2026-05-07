import React from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import api from '../utils/api';
import Navbar from '../components/Navbar';
import StatusBadge from '../components/StatusBadge';
import './taskdetail.css';

const TaskDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();

  const { data, isLoading, error } = useQuery({
    queryKey: ['task', id],
    queryFn: () => api.get(`/tasks/${id}`).then(r => r.data.task),
    refetchInterval: (data) =>
      data?.status === 'pending' || data?.status === 'running' ? 2000 : false,
  });

  const task = data;

  const formatResult = (result, operation) => {
    if (result === null || result === undefined) return null;
    if (operation === 'word_count' && typeof result === 'object') {
      return Object.entries(result).map(([k, v]) => (
        <div key={k} className="result-kv">
          <span className="result-key">{k.replace(/_/g, ' ')}</span>
          <span className="result-val mono">{v}</span>
        </div>
      ));
    }
    return <pre className="result-text mono">{String(result)}</pre>;
  };

  return (
    <div className="detail-page">
      <Navbar />
      <main className="detail-main">
        <button className="back-btn" onClick={() => navigate('/dashboard')}>
          ← Back to dashboard
        </button>

        {isLoading && (
          <div className="loading-grid" style={{ marginTop: '2rem' }}>
            <div className="skeleton-card" style={{ height: '200px' }} />
          </div>
        )}

        {error && (
          <div className="error-box">Failed to load task. <button onClick={() => navigate('/dashboard')}>Go back</button></div>
        )}

        {task && (
          <div className="detail-content">
            <div className="detail-header">
              <div>
                <h1 className="detail-title">{task.title}</h1>
                <p className="detail-id mono">ID: {task._id}</p>
              </div>
              <StatusBadge status={task.status} large />
            </div>

            <div className="detail-grid">
              {/* Meta */}
              <div className="detail-card">
                <h3 className="card-heading">Details</h3>
                <div className="meta-list">
                  <MetaRow label="Operation" value={<span className="chip mono">{task.operation}</span>} />
                  <MetaRow label="Created" value={new Date(task.createdAt).toLocaleString()} />
                  {task.startedAt && <MetaRow label="Started" value={new Date(task.startedAt).toLocaleString()} />}
                  {task.completedAt && <MetaRow label="Completed" value={new Date(task.completedAt).toLocaleString()} />}
                  {task.startedAt && task.completedAt && (
                    <MetaRow
                      label="Duration"
                      value={`${((new Date(task.completedAt) - new Date(task.startedAt)) / 1000).toFixed(2)}s`}
                    />
                  )}
                </div>
              </div>

              {/* Input */}
              <div className="detail-card">
                <h3 className="card-heading">Input Text</h3>
                <pre className="input-text mono">{task.inputText}</pre>
              </div>

              {/* Result */}
              {task.status === 'success' && task.result !== null && (
                <div className="detail-card result-card">
                  <h3 className="card-heading">Result</h3>
                  <div className="result-body">
                    {formatResult(task.result, task.operation)}
                  </div>
                </div>
              )}

              {/* Error */}
              {task.status === 'failed' && task.errorMessage && (
                <div className="detail-card error-card">
                  <h3 className="card-heading">Error</h3>
                  <pre className="error-msg mono">{task.errorMessage}</pre>
                </div>
              )}

              {/* Logs */}
              <div className="detail-card logs-card">
                <h3 className="card-heading">
                  Execution Logs
                  <span className="log-count">{task.logs?.length ?? 0} entries</span>
                </h3>
                <div className="logs-container">
                  {task.logs?.length > 0 ? task.logs.map((log, i) => (
                    <div key={i} className={`log-entry log-${log.level}`}>
                      <span className="log-time mono">
                        {new Date(log.timestamp).toLocaleTimeString()}
                      </span>
                      <span className={`log-level mono log-level-${log.level}`}>[{log.level.toUpperCase()}]</span>
                      <span className="log-msg">{log.message}</span>
                    </div>
                  )) : (
                    <p className="no-logs">No logs yet...</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

const MetaRow = ({ label, value }) => (
  <div className="meta-row">
    <span className="meta-label">{label}</span>
    <span className="meta-value">{value}</span>
  </div>
);

export default TaskDetailPage;
