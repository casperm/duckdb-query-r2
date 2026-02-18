'use client';

import React, { useMemo, useState } from 'react';
import type { QueryResult } from '@/lib/duckdb';

interface DataTableProps {
  result: QueryResult | null;
}

export default function DataTable({ result }: DataTableProps) {
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const sortedRows = useMemo(() => {
    if (!result || !sortCol) return result?.rows || [];
    return [...result.rows].sort((a, b) => {
      const va = a[sortCol];
      const vb = b[sortCol];
      if (va == null && vb == null) return 0;
      if (va == null) return sortDir === 'asc' ? -1 : 1;
      if (vb == null) return sortDir === 'asc' ? 1 : -1;
      if (typeof va === 'number' && typeof vb === 'number') {
        return sortDir === 'asc' ? va - vb : vb - va;
      }
      const sa = String(va);
      const sb = String(vb);
      return sortDir === 'asc' ? sa.localeCompare(sb) : sb.localeCompare(sa);
    });
  }, [result, sortCol, sortDir]);

  const handleSort = (col: string) => {
    if (sortCol === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortCol(col);
      setSortDir('asc');
    }
  };

  if (!result) {
    return (
      <div className="empty-state">
        <div className="empty-icon">📋</div>
        <h3>No Results</h3>
        <p>Execute a query to see results here. Press Ctrl+Enter or click the Run button.</p>
      </div>
    );
  }

  const isNumeric = (colIdx: number) => {
    const type = result.columnTypes[colIdx]?.toLowerCase() || '';
    return (
      type.includes('int') ||
      type.includes('float') ||
      type.includes('double') ||
      type.includes('decimal') ||
      type.includes('numeric') ||
      type.includes('bigint')
    );
  };

  return (
    <div className="data-table-container">
      <table className="data-table">
        <thead>
          <tr>
            <th style={{ width: 50, textAlign: 'center', color: 'var(--text-muted)' }}>#</th>
            {result.columns.map((col, i) => (
              <th key={col} onClick={() => handleSort(col)}>
                {col}
                <span className="sort-indicator">
                  {sortCol === col ? (sortDir === 'asc' ? '▲' : '▼') : ''}
                </span>
                <br />
                <span style={{ fontSize: 10, fontWeight: 400, color: 'var(--syntax-type)', opacity: 0.7 }}>
                  {result.columnTypes[i]}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sortedRows.map((row, rowIdx) => (
            <tr key={rowIdx}>
              <td style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: 11 }}>
                {rowIdx + 1}
              </td>
              {result.columns.map((col, colIdx) => {
                const val = row[col];
                const isNull = val === null || val === undefined;
                const isNum = isNumeric(colIdx);
                return (
                  <td
                    key={col}
                    className={`${isNull ? 'null-value' : ''} ${isNum ? 'number-value' : ''}`}
                  >
                    {isNull ? 'NULL' : String(val)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
