import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../utils/api';
import toast from 'react-hot-toast';
import TaskCard from '../components/TaskCard';
import CreateTaskModal from '../components/CreateTaskModal';
import StatsBar from '../components/StatsBar';
import Navbar from '../components/Navbar';
import './dashboard.css';

const DashboardPage = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);

  const { data: statsData } = useQuery({
    queryKey: ['task-stats'],
    queryFn: () => api.get('/tasks/stats').then(r => r.data.stats),
    refetchInterval: 5000,
  });

  const { data, isLoading } = useQuery({
    queryKey: ['tasks', page, statusFilter],
    queryFn: () => api.get('/tasks', { params: { page, limit: 10, status: statusFilter || undefined } }).then(r => r.data),
    refetchInterval: 5000,
    keepPreviousData: true,
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => api.delete(`/tasks/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries(['tasks']);
      queryClient.invalidateQueries(['task-stats']);
      toast.success('Task deleted');
    },
    onError: (err) => toast.error(err.response?.data?.error || 'Delete failed'),
  });

  const tasks = data?.tasks || [];
  const pagination = data?.pagination;

  return (
    <div className="dashboard">
      <Navbar />

      <main className="dash-main">
        <div className="dash-header">
          <div>
            <h1 className="dash-title">
              Tasks <span className="dash-count">{statsData?.total ?? '—'}</span>
            </h1>
            <p className="dash-sub">Welcome back, <strong>{user?.username}</strong></p>
          </div>
          <button className="btn-create" onClick={() => setShowCreate(true)}>
            + New Task
          </button>
        </div>

        <StatsBar stats={statsData} />

        <div className="filter-bar">
          {['', 'pending', 'running', 'success', 'failed'].map(s => (
            <button
              key={s}
              className={`filter-btn ${statusFilter === s ? 'active' : ''} ${s}`}
              onClick={() => { setStatusFilter(s); setPage(1); }}
            >
              {s === '' ? 'All' : s}
            </button>
          ))}
        </div>

        {isLoading ? (
          <div className="loading-grid">
            {[...Array(6)].map((_, i) => <div key={i} className="skeleton-card" />)}
          </div>
        ) : tasks.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">⬡</div>
            <p>No tasks yet. Create your first task to get started.</p>
            <button className="btn-create" onClick={() => setShowCreate(true)}>
              + Create Task
            </button>
          </div>
        ) : (
          <>
            <div className="task-grid">
              {tasks.map(task => (
                <TaskCard
                  key={task._id}
                  task={task}
                  onClick={() => navigate(`/tasks/${task._id}`)}
                  onDelete={() => deleteMutation.mutate(task._id)}
                />
              ))}
            </div>

            {pagination && pagination.pages > 1 && (
              <div className="pagination">
                <button disabled={page === 1} onClick={() => setPage(p => p - 1)}>← Prev</button>
                <span>{page} / {pagination.pages}</span>
                <button disabled={page === pagination.pages} onClick={() => setPage(p => p + 1)}>Next →</button>
              </div>
            )}
          </>
        )}
      </main>

      {showCreate && (
        <CreateTaskModal
          onClose={() => setShowCreate(false)}
          onCreated={() => {
            setShowCreate(false);
            queryClient.invalidateQueries(['tasks']);
            queryClient.invalidateQueries(['task-stats']);
          }}
        />
      )}
    </div>
  );
};

export default DashboardPage;
