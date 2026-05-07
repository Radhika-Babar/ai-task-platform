import React from 'react';
import StatusBadge from './StatusBadge';
import './TaskCard.css';

const OP_ICONS = {
  uppercase: 'AA',
  lowercase: 'aa',
  reverse: '⇄',
  word_count: '#',
};

const TaskCard = ({ task, onClick, onDelete }) => {
  const handleDelete = (e) => {
    e.stopPropagation();
    if (window.confirm('Delete this task?')) onDelete();
  };

  return (
    <div className={`task-card status-border-${task.status}`} onClick={onClick}>
      <div className="card-top">
        <div className="op-icon mono">{OP_ICONS[task.operation] ?? '?'}</div>
        <StatusBadge status={task.status} />
      </div>

      <h3 className="card-title">{task.title}</h3>

      <p className="card-preview">
        {task.inputText.length > 80
          ? task.inputText.slice(0, 80) + '…'
          : task.inputText}
      </p>

      <div className="card-footer">
        <span className="card-op mono">{task.operation}</span>
        <span className="card-date">{new Date(task.createdAt).toLocaleDateString()}</span>
        {task.status !== 'running' && (
          <button
            className="card-delete"
            onClick={handleDelete}
            title="Delete task"
          >✕</button>
        )}
      </div>
    </div>
  );
};

export default TaskCard;
