'use client';

import React, { useState } from 'react';
import DataTable from './DataTable';
import PlotlyChart from './PlotlyChart';
import type { QueryResult } from '@/lib/duckdb';

interface Message {
  type: 'info' | 'success' | 'error';
  text: string;
  time: string;
}

interface ResultsPanelProps {
  result: QueryResult | null;
  messages: Message[];
  isExecuting: boolean;
}

export default function ResultsPanel({ result, messages, isExecuting }: ResultsPanelProps) {
  const [activeTab, setActiveTab] = useState<'table' | 'chart' | 'messages'>('table');

  return (
    <div className="results-panel" style={{ flex: 1 }}>
      <div className="results-tabs">
        <button
          className={`results-tab ${activeTab === 'table' ? 'active' : ''}`}
          onClick={() => setActiveTab('table')}
        >
          <span className="tab-icon">📋</span>
          Results
          {result && <span className="tab-badge">{result.rowCount}</span>}
        </button>
        <button
          className={`results-tab ${activeTab === 'chart' ? 'active' : ''}`}
          onClick={() => setActiveTab('chart')}
        >
          <span className="tab-icon">📊</span>
          Chart
        </button>
        <button
          className={`results-tab ${activeTab === 'messages' ? 'active' : ''}`}
          onClick={() => setActiveTab('messages')}
        >
          <span className="tab-icon">💬</span>
          Messages
          {messages.length > 0 && <span className="tab-badge">{messages.length}</span>}
        </button>
      </div>

      <div className="results-content" style={{ position: 'relative' }}>
        {isExecuting && (
          <div className="loading-overlay">
            <div className="spinner" />
            <div className="loading-text">Executing query...</div>
          </div>
        )}

        {activeTab === 'table' && <DataTable result={result} />}
        {activeTab === 'chart' && <PlotlyChart result={result} />}
        {activeTab === 'messages' && (
          <div className="messages-panel">
            {messages.length === 0 ? (
              <div className="empty-state" style={{ height: 'auto', padding: 20 }}>
                <p style={{ fontSize: 12, color: 'var(--text-tertiary)' }}>
                  No messages yet. Execute a query to see logs here.
                </p>
              </div>
            ) : (
              messages.map((msg, i) => (
                <div key={i} className={`message-item ${msg.type}`}>
                  <span className="msg-time">[{msg.time}]</span>
                  <span className="msg-text">{msg.text}</span>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {result && (
        <div className="results-footer">
          <div className="footer-item">
            <span>Rows:</span>
            <strong>{result.rowCount}</strong>
          </div>
          <div className="footer-separator" />
          <div className="footer-item">
            <span>Columns:</span>
            <strong>{result.columns.length}</strong>
          </div>
          <div className="footer-separator" />
          <div className="footer-item">
            <span>Time:</span>
            <strong>{result.executionTime.toFixed(1)}ms</strong>
          </div>
        </div>
      )}
    </div>
  );
}
