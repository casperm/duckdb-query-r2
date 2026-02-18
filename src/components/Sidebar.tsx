'use client';

import React, { useState } from 'react';
import type { TableSchema } from '@/lib/duckdb';

interface R2Bucket {
  binding: string;
  name: string;
  label: string;
}

interface SidebarProps {
  tables: TableSchema[];
  buckets: R2Bucket[];
  selectedBucket: string | null;
  onSelectBucket: (binding: string) => void;
  isLoading: boolean;
  onGenerateDemo: () => void;
  onTableClick: (tableName: string) => void;
  duckdbReady: boolean;
  isGenerating: boolean;
  onConnect: () => void;
  connectedBucket: string | null;
  onRefresh: () => void;
  onRefreshFiles: () => void;
  fileExplorerKey?: number;
  width?: number;
}


import FileExplorer from './FileExplorer';

// ... (previous imports)

export default function Sidebar({
  tables,
  buckets,
  selectedBucket,
  onSelectBucket,
  isLoading,
  onGenerateDemo,
  onTableClick,
  duckdbReady,
  isGenerating,
  onConnect,
  connectedBucket,
  onRefresh,
  onRefreshFiles,
  fileExplorerKey,
  width,
}: SidebarProps) {
  const [expandedTables, setExpandedTables] = useState<Set<string>>(new Set());
  const [activeTab, setActiveTab] = useState<'tables' | 'files'>('tables');

  const toggleTable = (tableName: string) => {
    // ... (existing toggle logic)
    setExpandedTables((prev) => {
      const next = new Set(prev);
      if (next.has(tableName)) {
        next.delete(tableName);
      } else {
        next.add(tableName);
      }
      return next;
    });
  };

  const isConnected = !!(selectedBucket && selectedBucket === connectedBucket);

  return (
    <aside className="sidebar" style={width ? { flex: 1, minWidth: 0 } : undefined}>
      <div className="sidebar-header">
        <div className="sidebar-logo">🦆</div>
        <div>
          <div className="sidebar-title">DuckDB Query</div>
          <div className="sidebar-subtitle">Iceberg on R2</div>
        </div>
      </div>

      <div className="connection-status">
        {/* ... (existing status) */}
        <span
          className={`status-dot ${
            isLoading || isGenerating
              ? 'loading'
              : duckdbReady
              ? 'connected'
              : 'disconnected'
          }`}
        />
        <span>
          {isGenerating
            ? 'Generating TPC-DS...'
            : isLoading
            ? 'Loading...'
            : duckdbReady
            ? 'Ready'
            : 'Initializing...'}
        </span>
      </div>

      <div className="sidebar-actions">
        {/* ... (existing bucket selector) */}
        <div style={{ marginBottom: 12 }}>
          <label
            style={{
              fontSize: 10,
              color: 'var(--text-tertiary)',
              marginBottom: 4,
              display: 'block',
              fontWeight: 500,
            }}
          >
            ACTIVE BUCKET
          </label>
          <div style={{ display: 'flex', gap: 6 }}>
            <select
              value={selectedBucket || ''}
              onChange={(e) => onSelectBucket(e.target.value)}
              disabled={isLoading || isGenerating}
              style={{
                flex: 1,
                padding: '6px 8px',
                borderRadius: 'var(--border-radius)',
                border: '1px solid var(--border-color-strong)',
                background: 'var(--bg-tertiary)',
                color: 'var(--text-primary)',
                fontSize: 12,
                outline: 'none',
                cursor: 'pointer',
              }}
            >
              {buckets.length === 0 && <option value="">No buckets configured</option>}
              {buckets.map((b) => (
                <option key={b.binding} value={b.binding}>
                  {b.label}
                </option>
              ))}
            </select>
            <button
              className={`sidebar-btn ${isConnected ? 'secondary' : 'primary'}`}
              onClick={onConnect}
              disabled={!selectedBucket || isLoading || isGenerating || isConnected}
              title={isConnected ? 'Connected' : 'Connect to Bucket'}
              style={{ width: 32, padding: 0, justifyContent: 'center' }}
            >
              <span style={{ fontSize: 14 }}>{isConnected ? '✅' : '🔌'}</span>
            </button>
          </div>
        </div>

        <button
          className="sidebar-btn secondary"
          onClick={onGenerateDemo}
          disabled={!duckdbReady || isLoading || isGenerating || !isConnected}
          style={{ justifyContent: 'center' }}
        >
          <span className="btn-icon">⚡</span>
          Generate TPC-DS Demo
        </button>
        <div
          style={{
            fontSize: 10,
            color: 'var(--text-tertiary)',
            textAlign: 'center',
            marginTop: 4,
            lineHeight: 1.3,
          }}
        >
          Generates ~25 tables in browser, uploads to {connectedBucket ? 'R2' : 'bucket'}.
        </div>
      </div>

      {/* Tabs */}
      <div className="sidebar-tabs" style={{ 
        display: 'flex', 
        borderBottom: '1px solid var(--border-color)',
        padding: '0 12px'
      }}>
        <button 
          className={`sidebar-tab ${activeTab === 'tables' ? 'active' : ''}`}
          onClick={() => setActiveTab('tables')}
          style={{
            flex: 1,
            padding: '8px',
            background: 'none',
            border: 'none',
            borderBottom: activeTab === 'tables' ? '2px solid var(--accent-primary)' : '2px solid transparent',
            color: activeTab === 'tables' ? 'var(--text-primary)' : 'var(--text-tertiary)',
            cursor: 'pointer',
            fontSize: '11px',
            fontWeight: 500,
            transition: 'all var(--transition-fast)'
          }}
        >
          TABLES ({tables.length})
        </button>
        <button 
          className={`sidebar-tab ${activeTab === 'files' ? 'active' : ''}`}
          onClick={() => setActiveTab('files')}
          style={{
            flex: 1,
            padding: '8px',
            background: 'none',
            border: 'none',
            borderBottom: activeTab === 'files' ? '2px solid var(--accent-primary)' : '2px solid transparent',
            color: activeTab === 'files' ? 'var(--text-primary)' : 'var(--text-tertiary)',
            cursor: 'pointer',
            fontSize: '11px',
            fontWeight: 500,
            transition: 'all var(--transition-fast)'
          }}
        >
          FILES
        </button>
      </div>

      <div className="tree-view">
        {activeTab === 'tables' ? (
          <>
            <div className="tree-section-header" style={{ justifyContent: 'space-between' }}>
              <span>EXPLORER</span>
              <button
                onClick={onRefresh}
                disabled={!isConnected || isLoading || isGenerating}
                title="Refresh Tables"
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  padding: '0 4px',
                  fontSize: '12px',
                  opacity: isConnected ? 1 : 0.5,
                }}
              >
                🔄
              </button>
            </div>
            
            {tables.length > 0 ? (
              <>
                {tables.map((table) => (
                  <div key={table.name} className="tree-section">
                    <div
                      className="tree-item"
                      onClick={() => {
                        toggleTable(table.name);
                        onTableClick(table.name);
                      }}
                    >
                      <span className="tree-icon">
                        {expandedTables.has(table.name) ? '▼' : '▶'}
                      </span>
                      <span className="tree-icon table-icon">🗃️</span>
                      <span>{table.name}</span>
                    </div>
                    {expandedTables.has(table.name) &&
                      table.columns.map((col) => (
                        <div key={`${table.name}.${col.name}`} className="tree-column">
                          <span style={{ color: 'var(--syntax-column)' }}>◆</span>
                          <span>{col.name}</span>
                          <span className="col-type">{col.type}</span>
                        </div>
                      ))}
                  </div>
                ))}
              </>
            ) : (
              <div className="empty-state" style={{ padding: '20px', height: 'auto' }}>
                <p style={{ fontSize: '12px' }}>
                  {connectedBucket
                    ? 'Bucket is empty. Click "Generate TPC-DS Demo" to populate it.'
                    : 'Select a bucket and click Connect 🔌 to view tables.'}
                </p>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="tree-section-header" style={{ justifyContent: 'space-between' }}>
              <span>FILES</span>
              <button
                onClick={onRefreshFiles}
                disabled={!connectedBucket || isLoading || isGenerating}
                title="Refresh Files"
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  padding: '0 4px',
                  fontSize: '12px',
                  opacity: connectedBucket ? 1 : 0.5,
                }}
              >
                🔄
              </button>
            </div>
            <FileExplorer bucketBinding={connectedBucket} refreshKey={fileExplorerKey} />
          </>
        )}
      </div>
    </aside>
  );
}

