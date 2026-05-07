import React from 'react';
import './StatsBar.css';

const StatsBar = ({ stats }) => {
  if (!stats) return null;

  const items = [
    { label: 'Total',   value: stats.total,   cls: '' },
    { label: 'Pending', value: stats.pending,  cls: 'pending' },
    { label: 'Running', value: stats.running,  cls: 'running' },
    { label: 'Done',    value: stats.success,  cls: 'success' },
    { label: 'Failed',  value: stats.failed,   cls: 'failed' },
  ];

  return (
    <div className="stats-bar">
      {items.map(({ label, value, cls }) => (
        <div key={label} className={`stat-item ${cls}`}>
          <span className="stat-value mono">{value ?? 0}</span>
          <span className="stat-label">{label}</span>
        </div>
      ))}
    </div>
  );
};

export default StatsBar;
