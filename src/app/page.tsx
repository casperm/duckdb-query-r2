'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import Sidebar from '@/components/Sidebar';
import QueryEditor from '@/components/QueryEditor';
import ResultsPanel from '@/components/ResultsPanel';
import {
  initDuckDB,
  executeQuery,
  generateTpcdsData,
  registerAllSignedUrlViews,
  dropAllTables,
} from '@/lib/duckdb';
import { SAMPLE_QUERIES } from '@/lib/sample-queries';
// REMOVED: import { createIcebergTable } from '@/lib/iceberg-writer';
import type { QueryResult, TableSchema, CatalogTable } from '@/lib/duckdb';

interface Message {
  type: 'info' | 'success' | 'error';
  text: string;
  time: string;
}

interface R2Bucket {
  binding: string;
  name: string;
  label: string;
}

function getTimeStr(): string {
  return new Date().toLocaleTimeString('en-US', { hour12: false });
}

export default function HomePage() {
  const [query, setQuery] = useState(SAMPLE_QUERIES[0].sql);
  const [result, setResult] = useState<QueryResult | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [tables, setTables] = useState<TableSchema[]>([]);
  const [duckdbReady, setDuckdbReady] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isExecuting, setIsExecuting] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [editorHeight, setEditorHeight] = useState(300);
  const [fileExplorerKey, setFileExplorerKey] = useState(0);
  const [sidebarWidth, setSidebarWidth] = useState(280);
  
  // R2 State
  const [buckets, setBuckets] = useState<R2Bucket[]>([]);
  const [selectedBucket, setSelectedBucket] = useState<string | null>(null);
  const [connectedBucket, setConnectedBucket] = useState<string | null>(null);

  const isResizing = useRef(false);
  const startY = useRef(0);
  const startHeight = useRef(0);
  
  // Sidebar resize refs
  const isSidebarResizing = useRef(false);
  const sidebarStartX = useRef(0);
  const sidebarStartWidth = useRef(0);
  // Track if we have attempted initial auto-connection
  const hasAutoConnected = useRef(false);

  const addMessage = useCallback((type: Message['type'], text: string) => {
    setMessages((prev) => [...prev, { type, text, time: getTimeStr() }]);
  }, []);

  // Initialize DuckDB on mount
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        await initDuckDB();
        if (mounted) {
          setDuckdbReady(true);
          addMessage('success', 'DuckDB WASM initialized successfully');
        }
      } catch (err) {
        if (mounted) {
          addMessage('error', `Failed to initialize DuckDB: ${err}`);
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, [addMessage]);

  // Load buckets on mount
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/r2/init');
        const data = await res.json();
        if (data.buckets) {
          setBuckets(data.buckets);
          if (data.buckets.length > 0) {
            setSelectedBucket(data.buckets[0].binding);
          }
        }
        setIsLoading(false);
      } catch (err) {
        addMessage('error', `Failed to load buckets: ${err}`);
        setIsLoading(false);
      }
    })();
  }, [addMessage]);

  // Re-usable connection/refresh logic
  const performConnection = useCallback(async (bucketBinding: string) => {
      setIsLoading(true);
      setTables([]);
      
      try {
        await dropAllTables();
        
        addMessage('info', `Connecting to bucket binding: ${bucketBinding}...`);
        const res = await fetch(`/api/r2/init?bucket=${bucketBinding}`);
        const data = await res.json();
        
        // DEBUG: Log full response
        console.log('[Connection] /api/r2/init response:', data);
        console.log('[Connection] catalog:', data.catalog);
        console.log('[Connection] signedUrls:', data.signedUrls);
        console.log('[Connection] signedUrls count:', Object.keys(data.signedUrls || {}).length);
  
        if (data.error) throw new Error(data.error);
  
        setConnectedBucket(bucketBinding);
        setFileExplorerKey((prev) => prev + 1); // Trigger file explorer refresh
  
        if (data.catalog?.tables?.length > 0) {
          addMessage('info', `Found ${data.catalog.tables.length} tables in catalog. Registering views...`);
          
          const signedUrlCount = Object.keys(data.signedUrls || {}).length;
          console.log('[Connection] signedUrls available:', signedUrlCount);
          
          if (data.signedUrls && signedUrlCount > 0) {
            const result = await registerAllSignedUrlViews(data.signedUrls);
            console.log('[Connection] View registration result:', result);
            
            if (result.failed.length > 0) {
              addMessage('error', `Failed to register ${result.failed.length} views: ${result.failed.map(f => f.table).join(', ')}`);
            }
            
            // Reconstruct table schema from catalog
            const loadedTables: TableSchema[] = data.catalog.tables.map((t: CatalogTable) => ({
              name: t.name,
              columns: t.columns,
            }));
            
            setTables(loadedTables);
            addMessage('success', `Connected! Registered ${result.registered.length}/${loadedTables.length} tables from Iceberg catalog.`);
          } else {
            // Catalog has tables but no signed URLs generated!
            console.error('[Connection] ❌ Catalog has tables but signedUrls is empty!');
            addMessage('error', `Catalog has ${data.catalog.tables.length} tables but no signed URLs were generated. Check server logs.`);
          }
        } else if (data.isEmpty) {
          addMessage('success', 'Connected! Bucket is empty. Generate TPC-DS demo data to get started.');
        } else {
          console.log('[Connection] No tables in catalog - isEmpty:', data.isEmpty, 'catalog.tables:', data.catalog?.tables);
          addMessage('info', 'Connected! No Iceberg tables found in catalog.json. You can see raw files in the File Explorer or generate demo data.');
        }
      } catch (err) {
        console.error('[Connection] Error:', err);
        addMessage('error', `Failed to connect/refresh: ${err}`);
      } finally {
        setIsLoading(false);
      }
  }, [addMessage]);

  const handleConnect = useCallback(async () => {
    if (!selectedBucket || !duckdbReady) return;
    setConnectedBucket(null); // Reset connection state before new connection
    await performConnection(selectedBucket);
  }, [selectedBucket, duckdbReady, performConnection]);
  
  const handleRefresh = useCallback(async () => {
      if (!connectedBucket || !duckdbReady) return;
      addMessage('info', 'Refreshing tables...');
      await performConnection(connectedBucket);
  }, [connectedBucket, duckdbReady, performConnection, addMessage]);

  // Auto-connect once ready
  useEffect(() => {
    if (duckdbReady && selectedBucket && !connectedBucket && !hasAutoConnected.current) {
        // Only run once
        hasAutoConnected.current = true;
        // Don't block UI if performConnection fails, let it run
        performConnection(selectedBucket);
    }
  }, [duckdbReady, selectedBucket, connectedBucket, performConnection]);

  const handleExecute = useCallback(async () => {
    if (!duckdbReady || !query.trim()) return;
    setIsExecuting(true);
    addMessage('info', `Executing: ${query.trim().substring(0, 100)}...`);
    try {
      const r = await executeQuery(query);
      setResult(r);
      addMessage(
        'success',
        `Query completed: ${r.rowCount} rows in ${r.executionTime.toFixed(1)}ms`
      );
    } catch (err) {
      addMessage('error', `Query error: ${err}`);
      setResult(null);
    } finally {
      setIsExecuting(false);
    }
  }, [duckdbReady, query, addMessage]);

  const handleGenerateDemo = useCallback(async () => {
    if (!duckdbReady || !connectedBucket) {
      addMessage('error', 'Please connect to a bucket first.');
      return;
    }
    setIsGenerating(true);
    try {
      await generateTpcdsData(connectedBucket, (p) => {
        const prefix = p.current && p.total ? `[${p.current}/${p.total}]` : '';
        addMessage('info', `[${p.step}] ${prefix} ${p.detail}`);
      });

      addMessage('success', 'TPC-DS demo generation complete (Iceberg format)! Refreshing...');

      // Refresh table explorer (re-reads catalog + registers views)
      await handleRefresh();
      // Refresh file explorer
      setFileExplorerKey((k) => k + 1);
    } catch (err) {
      addMessage('error', `Generation failed: ${err}`);
      console.error(err);
    } finally {
      setIsGenerating(false);
    }
  }, [duckdbReady, connectedBucket, addMessage, handleRefresh]);

  const handleTableClick = useCallback(
    (tableName: string) => {
      setQuery(`SELECT * FROM ${tableName} LIMIT 100;`);
    },
    []
  );

  const handleSampleQueryChange = useCallback(
    (e: React.ChangeEvent<HTMLSelectElement>) => {
      const idx = parseInt(e.target.value, 10);
      if (idx >= 0 && idx < SAMPLE_QUERIES.length) {
        // Mask existing query and append new one
        setQuery((prevQuery) => {
            const masked = prevQuery ? `/*\n${prevQuery.replace(/\*\//g, '* /')}\n*/` : '';
            return `${masked}\n\n${SAMPLE_QUERIES[idx].sql}`;
        });
      }
    },
    []
  );

  // Editor resize handle logic (vertical)
  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      isResizing.current = true;
      startY.current = e.clientY;
      startHeight.current = editorHeight;
      document.body.style.cursor = 'row-resize';
      document.body.style.userSelect = 'none';
    },
    [editorHeight]
  );
  
  // Sidebar resize handle logic (horizontal)
  const handleSidebarMouseDown = useCallback(
    (e: React.MouseEvent) => {
      isSidebarResizing.current = true;
      sidebarStartX.current = e.clientX;
      sidebarStartWidth.current = sidebarWidth;
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
    },
    [sidebarWidth]
  );
  
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      // Handle editor vertical resize
      if (isResizing.current) {
        const delta = e.clientY - startY.current;
        const newHeight = Math.max(120, Math.min(window.innerHeight - 250, startHeight.current + delta));
        setEditorHeight(newHeight);
      }
      // Handle sidebar horizontal resize
      if (isSidebarResizing.current) {
        const delta = e.clientX - sidebarStartX.current;
        const newWidth = Math.max(200, Math.min(500, sidebarStartWidth.current + delta));
        setSidebarWidth(newWidth);
      }
    };
    const handleMouseUp = () => {
      isResizing.current = false;
      isSidebarResizing.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, []);

  return (
    <div className="app-container">
      <div className="sidebar-wrapper" style={{ width: sidebarWidth, minWidth: sidebarWidth, flexShrink: 0, display: 'flex' }}>
        <Sidebar
          tables={tables}
          buckets={buckets}
          selectedBucket={selectedBucket}
          onSelectBucket={setSelectedBucket}
          isLoading={isLoading}
          onGenerateDemo={handleGenerateDemo}
          onTableClick={handleTableClick}
          duckdbReady={duckdbReady}
          isGenerating={isGenerating}
          onConnect={handleConnect}
          connectedBucket={connectedBucket}
          onRefresh={handleRefresh}
          onRefreshFiles={() => setFileExplorerKey((prev) => prev + 1)}
          fileExplorerKey={fileExplorerKey}
          width={sidebarWidth}
        />
        {/* Sidebar Resize Handle */}
        <div className="resize-handle-v" onMouseDown={handleSidebarMouseDown} />
      </div>

      <main className="main-content">
        {/* Toolbar */}
        <div className="toolbar">
          <button
            className="toolbar-btn run-btn"
            onClick={handleExecute}
            disabled={isExecuting || !duckdbReady}
          >
            ▶ Run
          </button>
          <span className="toolbar-info" style={{ fontSize: 10, color: 'var(--text-muted)' }}>
            Ctrl+Enter
          </span>
          <div className="toolbar-separator" />
          <select
            className="toolbar-select"
            onChange={handleSampleQueryChange}
            defaultValue="-1"
          >
            <option value="-1" disabled>
              📝 Sample Queries...
            </option>
            {SAMPLE_QUERIES.map((sq, i) => (
              <option key={i} value={i}>
                {sq.category}: {sq.name}
              </option>
            ))}
          </select>
          <div className="toolbar-spacer" />
          {result && (
            <div className="toolbar-info">
              {result.rowCount} rows · {result.executionTime.toFixed(1)}ms
            </div>
          )}
        </div>

        {/* Editor */}
        <div style={{ height: editorHeight, flexShrink: 0 }}>
          <QueryEditor
            value={query}
            onChange={setQuery}
            onExecute={handleExecute}
            tables={tables}
          />
        </div>

        {/* Resize Handle */}
        <div className="resize-handle-h" onMouseDown={handleMouseDown} />

        {/* Results */}
        <ResultsPanel result={result} messages={messages} isExecuting={isExecuting} />
      </main>
    </div>
  );
}
