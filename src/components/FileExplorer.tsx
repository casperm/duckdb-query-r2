
'use client';

import React, { useState, useEffect, useCallback } from 'react';

interface R2Object {
  key: string;
  size: number;
  uploaded: string;
  httpMetadata?: {
    contentType?: string;
  };
}

interface FileExplorerProps {
  bucketBinding: string | null;
  refreshKey?: number;
}

interface TreeNode {
  name: string;
  path: string;
  isFolder: boolean;
  children: TreeNode[];
  size: number;
  fileCount: number;
  object?: R2Object;
}

function buildTree(files: R2Object[]): TreeNode[] {
  const root: TreeNode[] = [];

  files.forEach((file) => {
    const parts = file.key.split('/').filter(Boolean);
    let currentLevel = root;
    let currentPath = '';

    parts.forEach((part, index) => {
      currentPath += (currentPath ? '/' : '') + part;
      const isLast = index === parts.length - 1;

      let existingNode = currentLevel.find((node) => node.name === part);

      if (!existingNode) {
        existingNode = {
          name: part,
          path: currentPath,
          isFolder: !isLast,
          children: [],
          object: isLast ? file : undefined,
          size: isLast ? file.size : 0,
          fileCount: isLast ? 1 : 0,
        };
        currentLevel.push(existingNode);
      } else if (!isLast) {
        existingNode.size = (existingNode.size || 0) + file.size;
        existingNode.fileCount = (existingNode.fileCount || 0) + 1;
      }

      if (!isLast) {
        currentLevel = existingNode.children;
      }
    });
  });

  // Sort: folders first, then files, alphabetically
  const sortNodes = (nodes: TreeNode[]) => {
    nodes.sort((a, b) => {
      if (a.isFolder !== b.isFolder) return a.isFolder ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    nodes.forEach((n) => {
      if (n.children.length > 0) sortNodes(n.children);
    });
  };
  sortNodes(root);

  return root;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

function getFileIcon(name: string): string {
  if (name.endsWith('.parquet')) return '📦';
  if (name.endsWith('.json')) return '📄';
  if (name.endsWith('.avro')) return '🧬';
  if (name.endsWith('.metadata.json')) return '🏷️';
  return '📝';
}

function FileTreeNode({
  node,
  expandedFolders,
  toggleFolder,
}: {
  node: TreeNode;
  expandedFolders: Set<string>;
  toggleFolder: (path: string) => void;
}) {
  const isExpanded = expandedFolders.has(node.path);

  if (node.isFolder) {
    return (
      <div className="tree-section">
        <div
          className="tree-item"
          onClick={() => toggleFolder(node.path)}
          title={`${node.fileCount} files, ${formatSize(node.size)}`}
        >
          <span className="tree-icon">{isExpanded ? '▼' : '▶'}</span>
          <span className="tree-icon table-icon">{isExpanded ? '📂' : '📁'}</span>
          <span>{node.name}</span>
        </div>
        {isExpanded &&
          node.children.map((child) => (
            <div key={child.path} style={{ paddingLeft: 12 }}>
              <FileTreeNode
                node={child}
                expandedFolders={expandedFolders}
                toggleFolder={toggleFolder}
              />
            </div>
          ))}
      </div>
    );
  }

  // File node — rendered like a column in the tables explorer
  return (
    <div
      className="tree-column"
      title={`Size: ${formatSize(node.size)}\nType: ${node.object?.httpMetadata?.contentType || 'unknown'}`}
    >
      <span style={{ color: 'var(--syntax-column)' }}>{getFileIcon(node.name)}</span>
      <span>{node.name}</span>
      <span className="col-type">{formatSize(node.size)}</span>
    </div>
  );
}

export default function FileExplorer({ bucketBinding, refreshKey }: FileExplorerProps) {
  const [files, setFiles] = useState<R2Object[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set());

  const fetchFiles = useCallback(async () => {
    if (!bucketBinding) {
      setFiles([]);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/r2/files?bucket=${bucketBinding}`);
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      setFiles(data.objects || []);
    } catch (err) {
      console.error('Failed to fetch files:', err);
      setError('Failed to load files.');
    } finally {
      setLoading(false);
    }
  }, [bucketBinding]);

  useEffect(() => {
    fetchFiles();
  }, [fetchFiles, refreshKey]);

  const toggleFolder = useCallback((path: string) => {
    setExpandedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  }, []);

  if (!bucketBinding) {
    return (
      <div className="empty-state" style={{ padding: '20px', height: 'auto' }}>
        <p style={{ fontSize: '12px' }}>
          Select a bucket and click Connect 🔌 to view files.
        </p>
      </div>
    );
  }

  if (loading) {
    return (
      <div style={{ padding: '20px', textAlign: 'center', color: 'var(--text-tertiary)', fontSize: '12px' }}>
        Loading files...
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ padding: '20px', color: 'var(--status-error)', fontSize: '12px' }}>
        {error}
      </div>
    );
  }

  if (files.length === 0) {
    return (
      <div className="empty-state" style={{ padding: '20px', height: 'auto' }}>
        <p style={{ fontSize: '12px' }}>
          Bucket is empty. Click &quot;Generate TPC-DS Demo&quot; to populate it.
        </p>
      </div>
    );
  }

  const tree = buildTree(files);

  return (
    <>
      {tree.map((node) => (
        <FileTreeNode
          key={node.path}
          node={node}
          expandedFolders={expandedFolders}
          toggleFolder={toggleFolder}
        />
      ))}
    </>
  );
}
