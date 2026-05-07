import React, { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import api from '../utils/api';
import toast from 'react-hot-toast';
import './CreateTaskModal.css';

const OPERATIONS = [
  { value: 'uppercase',   label: 'UPPERCASE',    desc: 'Convert all text to uppercase' },
  { value: 'lowercase',   label: 'lowercase',    desc: 'Convert all text to lowercase' },
  { value: 'reverse',     label: '⇄ Reverse',    desc: 'Reverse the entire string' },
  { value: 'word_count',  label: '# Word Count', desc: 'Analyze words, sentences & more' },
];

const CreateTaskModal = ({ onClose, onCreated }) => {
  const [form, setForm] = useState({ title: '', inputText: '', operation: '' });
  const [errors, setErrors] = useState({});

  const mutation = useMutation({
    mutationFn: (data) => api.post('/tasks', data),
    onSuccess: () => {
      toast.success('Task created and queued!');
      onCreated();
    },
    onError: (err) => toast.error(err.response?.data?.error || 'Failed to create task'),
  });

  const validate = () => {
    const e = {};
    if (!form.title.trim()) e.title = 'Title is required';
    if (!form.inputText.trim()) e.inputText = 'Input text is required';
    if (!form.operation) e.operation = 'Select an operation';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (validate()) mutation.mutate(form);
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2>New Task</h2>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>

        <form onSubmit={handleSubmit} className="modal-form">
          <div className="field">
            <label>Title</label>
            <input
              type="text"
              placeholder="e.g. Count words in report"
              value={form.title}
              onChange={e => setForm(p => ({ ...p, title: e.target.value }))}
              maxLength={100}
              autoFocus
            />
            {errors.title && <span className="field-err">{errors.title}</span>}
          </div>

          <div className="field">
            <label>
              Input Text
              <span className="char-count">{form.inputText.length}/10000</span>
            </label>
            <textarea
              placeholder="Paste or type the text to process..."
              value={form.inputText}
              onChange={e => setForm(p => ({ ...p, inputText: e.target.value }))}
              rows={5}
              maxLength={10000}
            />
            {errors.inputText && <span className="field-err">{errors.inputText}</span>}
          </div>

          <div className="field">
            <label>Operation</label>
            <div className="op-grid">
              {OPERATIONS.map(op => (
                <button
                  key={op.value}
                  type="button"
                  className={`op-btn ${form.operation === op.value ? 'selected' : ''}`}
                  onClick={() => setForm(p => ({ ...p, operation: op.value }))}
                >
                  <span className="op-label mono">{op.label}</span>
                  <span className="op-desc">{op.desc}</span>
                </button>
              ))}
            </div>
            {errors.operation && <span className="field-err">{errors.operation}</span>}
          </div>

          <div className="modal-actions">
            <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn-primary" disabled={mutation.isPending}>
              {mutation.isPending ? <span className="spinner" /> : 'Run Task →'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default CreateTaskModal;
