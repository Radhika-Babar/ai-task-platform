import React from 'react';
import './StatusBadge.css';

const dots = { pending: '○', running: '◉', success: '●', failed: '✕' };

const StatusBadge = ({ status, large }) => (
  <span className={`status-badge status-${status} ${large ? 'large' : ''}`}>
    <span className={`status-dot ${status === 'running' ? 'pulse' : ''}`}>{dots[status]}</span>
    {status}
  </span>
);

export default StatusBadge;
