'use client';

import React, { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import type { QueryResult } from '@/lib/duckdb';

// Dynamic import Plotly to avoid SSR issues
const Plot = dynamic(() => import('react-plotly.js'), { ssr: false });

interface PlotlyChartProps {
  result: QueryResult | null;
}

type ChartType = 'bar' | 'line' | 'scatter' | 'pie';

export default function PlotlyChart({ result }: PlotlyChartProps) {
  const [chartType, setChartType] = useState<ChartType>('bar');
  const [xCol, setXCol] = useState<string>('');
  const [yCol, setYCol] = useState<string>('');

  const numericCols = useMemo(() => {
    if (!result) return [];
    return result.columns.filter((_, i) => {
      const t = result.columnTypes[i]?.toLowerCase() || '';
      return t.includes('int') || t.includes('float') || t.includes('double') || t.includes('decimal') || t.includes('numeric') || t.includes('bigint');
    });
  }, [result]);

  const categoryCols = useMemo(() => {
    if (!result) return [];
    return result.columns.filter((_, i) => {
      const t = result.columnTypes[i]?.toLowerCase() || '';
      return t.includes('varchar') || t.includes('text') || t.includes('date') || t.includes('string');
    });
  }, [result]);

  // Auto-select columns on first load
  const effectiveX = xCol || categoryCols[0] || result?.columns[0] || '';
  const effectiveY = yCol || numericCols[0] || result?.columns[1] || '';

  if (!result || result.rows.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-icon">📊</div>
        <h3>No Data to Visualize</h3>
        <p>Execute a query first, then switch to the Chart tab to visualize the results.</p>
      </div>
    );
  }

  const xData = result.rows.map((r) => r[effectiveX]);
  const yData = result.rows.map((r) => Number(r[effectiveY]) || 0);

  const plotlyLayout: Partial<Plotly.Layout> = {
    paper_bgcolor: 'transparent',
    plot_bgcolor: 'rgba(45, 40, 36, 0.5)',
    font: {
      family: 'Inter, sans-serif',
      color: '#c4b8ac',
      size: 12,
    },
    margin: { l: 60, r: 30, t: 30, b: 60 },
    xaxis: {
      title: { text: effectiveX },
      gridcolor: 'rgba(244, 162, 97, 0.08)',
      linecolor: 'rgba(244, 162, 97, 0.2)',
      tickfont: { size: 11 },
    },
    yaxis: {
      title: { text: effectiveY },
      gridcolor: 'rgba(244, 162, 97, 0.08)',
      linecolor: 'rgba(244, 162, 97, 0.2)',
      tickfont: { size: 11 },
    },
    autosize: true,
    showlegend: false,
  };

  const colorscale = [
    '#e07a5f', '#f4a261', '#e9c46a', '#81b29a', '#8ecae6',
    '#d4a5ff', '#c97b5a', '#a3b18a', '#db7093', '#87ceeb',
  ];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let plotData: any[];

  if (chartType === 'pie') {
    plotData = [{
      type: 'pie' as const,
      labels: xData,
      values: yData,
      marker: { colors: colorscale },
      textfont: { color: '#f5f0eb' },
      hoverinfo: 'label+value+percent',
      hole: 0.35,
    }];
  } else {
    plotData = [{
      type: chartType as 'bar' | 'scatter',
      mode: chartType === 'line' ? 'lines+markers' : chartType === 'scatter' ? 'markers' : undefined,
      x: xData,
      y: yData,
      marker: {
        color: chartType === 'bar'
          ? xData.map((_, i) => colorscale[i % colorscale.length])
          : 'var(--accent-primary)',
        size: chartType === 'scatter' ? 8 : undefined,
        line: chartType === 'scatter' ? { width: 1, color: 'rgba(224, 122, 95, 0.5)' } : undefined,
      },
      line: chartType === 'line' ? { color: '#e07a5f', width: 2.5, shape: 'spline' } : undefined,
      fill: chartType === 'line' ? 'tozeroy' : undefined,
      fillcolor: chartType === 'line' ? 'rgba(224, 122, 95, 0.1)' : undefined,
    }];
  }

  return (
    <div className="chart-panel">
      <div className="chart-controls">
        <div className="chart-control-group">
          <label>Chart Type</label>
          <select value={chartType} onChange={(e) => setChartType(e.target.value as ChartType)}>
            <option value="bar">Bar</option>
            <option value="line">Line</option>
            <option value="scatter">Scatter</option>
            <option value="pie">Pie</option>
          </select>
        </div>
        <div className="chart-control-group">
          <label>X Axis</label>
          <select value={effectiveX} onChange={(e) => setXCol(e.target.value)}>
            {result.columns.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        {chartType !== 'pie' && (
          <div className="chart-control-group">
            <label>Y Axis</label>
            <select value={effectiveY} onChange={(e) => setYCol(e.target.value)}>
              {result.columns.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
        )}
      </div>
      <div className="chart-container">
        <Plot
          data={plotData}
          layout={plotlyLayout}
          config={{
            displayModeBar: true,
            displaylogo: false,
            responsive: true,
            modeBarButtonsToRemove: ['lasso2d', 'select2d'],
          }}
          useResizeHandler
          style={{ width: '100%', height: '100%' }}
        />
      </div>
    </div>
  );
}
