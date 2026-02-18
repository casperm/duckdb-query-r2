'use client';

import React, { useRef, useEffect, useCallback, useMemo } from 'react';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap, lineNumbers, highlightActiveLineGutter, highlightActiveLine } from '@codemirror/view';
import { defaultKeymap, indentWithTab, history, historyKeymap } from '@codemirror/commands';
import { sql, PostgreSQL } from '@codemirror/lang-sql';
import { autocompletion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete';
import { syntaxHighlighting, HighlightStyle } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import type { TableSchema } from '@/lib/duckdb';

// DuckDB function completions (omitted full list for brevity, same as previous)
const DUCKDB_FUNCTIONS = [
  // Aggregate
  { label: 'COUNT', type: 'function', detail: '(expr) → BIGINT' },
  { label: 'SUM', type: 'function', detail: '(expr) → numeric' },
  { label: 'AVG', type: 'function', detail: '(expr) → DOUBLE' },
  { label: 'MIN', type: 'function', detail: '(expr) → same' },
  { label: 'MAX', type: 'function', detail: '(expr) → same' },
  { label: 'FIRST', type: 'function', detail: '(expr) → same' },
  { label: 'LAST', type: 'function', detail: '(expr) → same' },
  { label: 'LIST', type: 'function', detail: '(expr) → LIST' },
  { label: 'STRING_AGG', type: 'function', detail: '(expr, sep) → VARCHAR' },
  { label: 'ARRAY_AGG', type: 'function', detail: '(expr) → LIST' },
  { label: 'MEDIAN', type: 'function', detail: '(expr) → numeric' },
  { label: 'MODE', type: 'function', detail: '(expr) → same' },
  { label: 'STDDEV', type: 'function', detail: '(expr) → DOUBLE' },
  { label: 'VARIANCE', type: 'function', detail: '(expr) → DOUBLE' },
  { label: 'CORR', type: 'function', detail: '(y, x) → DOUBLE' },
  { label: 'COVAR_POP', type: 'function', detail: '(y, x) → DOUBLE' },
  // String
  { label: 'LENGTH', type: 'function', detail: '(str) → INTEGER' },
  { label: 'LOWER', type: 'function', detail: '(str) → VARCHAR' },
  { label: 'UPPER', type: 'function', detail: '(str) → VARCHAR' },
  { label: 'TRIM', type: 'function', detail: '(str) → VARCHAR' },
  { label: 'LTRIM', type: 'function', detail: '(str) → VARCHAR' },
  { label: 'RTRIM', type: 'function', detail: '(str) → VARCHAR' },
  { label: 'CONCAT', type: 'function', detail: '(str, ...) → VARCHAR' },
  { label: 'SUBSTRING', type: 'function', detail: '(str, start, len) → VARCHAR' },
  { label: 'REPLACE', type: 'function', detail: '(str, from, to) → VARCHAR' },
  { label: 'REGEXP_MATCHES', type: 'function', detail: '(str, pattern) → BOOLEAN' },
  { label: 'REGEXP_REPLACE', type: 'function', detail: '(str, pattern, repl) → VARCHAR' },
  { label: 'REGEXP_EXTRACT', type: 'function', detail: '(str, pattern) → VARCHAR' },
  { label: 'SPLIT_PART', type: 'function', detail: '(str, delim, n) → VARCHAR' },
  { label: 'CONTAINS', type: 'function', detail: '(str, search) → BOOLEAN' },
  { label: 'STARTS_WITH', type: 'function', detail: '(str, prefix) → BOOLEAN' },
  { label: 'ENDS_WITH', type: 'function', detail: '(str, suffix) → BOOLEAN' },
  { label: 'REVERSE', type: 'function', detail: '(str) → VARCHAR' },
  { label: 'REPEAT', type: 'function', detail: '(str, n) → VARCHAR' },
  { label: 'LPAD', type: 'function', detail: '(str, len, pad) → VARCHAR' },
  { label: 'RPAD', type: 'function', detail: '(str, len, pad) → VARCHAR' },
  // Date/Time
  { label: 'CURRENT_DATE', type: 'function', detail: '→ DATE' },
  { label: 'CURRENT_TIMESTAMP', type: 'function', detail: '→ TIMESTAMP' },
  { label: 'NOW', type: 'function', detail: '() → TIMESTAMP' },
  { label: 'DATE_PART', type: 'function', detail: '(part, date) → BIGINT' },
  { label: 'DATE_TRUNC', type: 'function', detail: '(part, date) → TIMESTAMP' },
  { label: 'DATE_DIFF', type: 'function', detail: '(part, start, end) → BIGINT' },
  { label: 'DATE_ADD', type: 'function', detail: '(date, interval) → DATE' },
  { label: 'EXTRACT', type: 'function', detail: '(part FROM date) → BIGINT' },
  { label: 'STRFTIME', type: 'function', detail: '(format, date) → VARCHAR' },
  { label: 'STRPTIME', type: 'function', detail: '(str, format) → TIMESTAMP' },
  { label: 'AGE', type: 'function', detail: '(d1, d2) → INTERVAL' },
  { label: 'MAKE_DATE', type: 'function', detail: '(y, m, d) → DATE' },
  { label: 'MAKE_TIMESTAMP', type: 'function', detail: '(y,m,d,h,min,s) → TIMESTAMP' },
  // Numeric
  { label: 'ABS', type: 'function', detail: '(x) → same' },
  { label: 'CEIL', type: 'function', detail: '(x) → same' },
  { label: 'FLOOR', type: 'function', detail: '(x) → same' },
  { label: 'ROUND', type: 'function', detail: '(x, n) → same' },
  { label: 'POWER', type: 'function', detail: '(x, y) → DOUBLE' },
  { label: 'SQRT', type: 'function', detail: '(x) → DOUBLE' },
  { label: 'LOG', type: 'function', detail: '(x) → DOUBLE' },
  { label: 'LOG2', type: 'function', detail: '(x) → DOUBLE' },
  { label: 'LN', type: 'function', detail: '(x) → DOUBLE' },
  { label: 'GREATEST', type: 'function', detail: '(a, b, ...) → same' },
  { label: 'LEAST', type: 'function', detail: '(a, b, ...) → same' },
  { label: 'RANDOM', type: 'function', detail: '() → DOUBLE' },
  // Window
  { label: 'ROW_NUMBER', type: 'function', detail: '() → BIGINT' },
  { label: 'RANK', type: 'function', detail: '() → BIGINT' },
  { label: 'DENSE_RANK', type: 'function', detail: '() → BIGINT' },
  { label: 'NTILE', type: 'function', detail: '(n) → BIGINT' },
  { label: 'LAG', type: 'function', detail: '(expr, offset) → same' },
  { label: 'LEAD', type: 'function', detail: '(expr, offset) → same' },
  { label: 'FIRST_VALUE', type: 'function', detail: '(expr) → same' },
  { label: 'LAST_VALUE', type: 'function', detail: '(expr) → same' },
  { label: 'NTH_VALUE', type: 'function', detail: '(expr, n) → same' },
  // Type conversion
  { label: 'CAST', type: 'keyword', detail: '(expr AS type) → type' },
  { label: 'TRY_CAST', type: 'function', detail: '(expr AS type) → type|NULL' },
  { label: 'TYPEOF', type: 'function', detail: '(expr) → VARCHAR' },
  // Conditional
  { label: 'COALESCE', type: 'function', detail: '(a, b, ...) → same' },
  { label: 'NULLIF', type: 'function', detail: '(a, b) → same|NULL' },
  { label: 'IF', type: 'function', detail: '(cond, then, else) → same' },
  { label: 'IIF', type: 'function', detail: '(cond, then, else) → same' },
  // DuckDB specific
  { label: 'READ_PARQUET', type: 'function', detail: "(path) → TABLE" },
  { label: 'READ_CSV_AUTO', type: 'function', detail: "(path) → TABLE" },
  { label: 'READ_JSON_AUTO', type: 'function', detail: "(path) → TABLE" },
  { label: 'UNNEST', type: 'function', detail: '(list) → TABLE' },
  { label: 'GENERATE_SERIES', type: 'function', detail: '(start, stop, step) → TABLE' },
  { label: 'RANGE', type: 'function', detail: '(start, stop, step) → TABLE' },
  { label: 'STRUCT_PACK', type: 'function', detail: '(k1:=v1, ...) → STRUCT' },
  { label: 'LIST_VALUE', type: 'function', detail: '(a, b, ...) → LIST' },
  { label: 'MAP', type: 'function', detail: '(keys, values) → MAP' },
];

function duckdbCompletions(context: CompletionContext): CompletionResult | null {
  const word = context.matchBefore(/\w*/);
  if (!word || (word.from === word.to && !context.explicit)) return null;

  return {
    from: word.from,
    options: DUCKDB_FUNCTIONS,
    validFor: /^\w*$/,
  };
}

// Warm theme syntax highlighting
const warmHighlighting = HighlightStyle.define([
  { tag: tags.keyword, color: 'var(--syntax-keyword)', fontWeight: '600' },
  { tag: tags.string, color: 'var(--syntax-string)' },
  { tag: tags.number, color: 'var(--syntax-number)' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: 'var(--syntax-function)' },
  { tag: tags.operator, color: 'var(--syntax-operator)' },
  { tag: tags.comment, color: 'var(--syntax-comment)', fontStyle: 'italic' },
  { tag: tags.typeName, color: 'var(--syntax-type)' },
  { tag: tags.bool, color: 'var(--syntax-number)' },
  { tag: tags.null, color: 'var(--syntax-comment)' },
  { tag: tags.punctuation, color: 'var(--text-tertiary)' },
  { tag: tags.bracket, color: 'var(--text-secondary)' },
  { tag: tags.variableName, color: 'var(--text-primary)' },
  { tag: tags.propertyName, color: 'var(--syntax-column)' },
]);

const warmTheme = EditorView.theme({
  '&': {
    backgroundColor: 'var(--bg-tertiary)',
    color: 'var(--text-primary)',
  },
  '.cm-content': {
    caretColor: 'var(--accent-primary)',
  },
  '&.cm-focused .cm-cursor': {
    borderLeftColor: 'var(--accent-primary)',
  },
  '.cm-gutters': {
    backgroundColor: 'var(--bg-secondary)',
    color: 'var(--text-muted)',
    border: 'none',
    borderRight: '1px solid var(--border-color)',
  },
  '.cm-activeLineGutter': {
    backgroundColor: 'var(--bg-tertiary)',
  },
});

interface QueryEditorProps {
  value: string;
  onChange: (value: string) => void;
  onExecute: () => void;
  tables: TableSchema[];
}

export default function QueryEditor({ value, onChange, onExecute, tables }: QueryEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);

  // Build schema for CodeMirror SQL autocomplete
  const schema = useMemo(() => {
    const schemaObj: Record<string, string[]> = {};
    tables.forEach((t) => {
      schemaObj[t.name] = t.columns.map((c) => c.name);
    });
    return schemaObj;
  }, [tables]);

  const handleExecute = useCallback(() => {
    onExecute();
  }, [onExecute]);

  // Sync value from prop to editor (one-way sync)
  useEffect(() => {
    const view = viewRef.current;
    if (view && value !== view.state.doc.toString()) {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: value },
      });
    }
  }, [value]);

  useEffect(() => {
    if (!editorRef.current) return;

    const extensions = [
      warmTheme,
      lineNumbers(),
      highlightActiveLineGutter(),
      highlightActiveLine(),
      history(),
      highlightSelectionMatches(),
      sql({
        dialect: PostgreSQL,
        schema,
        upperCaseKeywords: true,
      }),
      autocompletion({
        override: [duckdbCompletions],
        defaultKeymap: true,
        activateOnTyping: true,
        maxRenderedOptions: 30,
      }),
      syntaxHighlighting(warmHighlighting),
      keymap.of([
        ...defaultKeymap,
        ...historyKeymap,
        ...searchKeymap,
        indentWithTab,
        {
          key: 'Mod-Enter',
          run: () => {
            handleExecute();
            return true;
          },
        },
      ]),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          onChange(update.state.doc.toString());
        }
      }),
      EditorView.lineWrapping,
    ];

    const state = EditorState.create({
      doc: value,
      extensions,
    });

    const view = new EditorView({
      state,
      parent: editorRef.current,
    });

    viewRef.current = view;

    return () => {
      view.destroy();
    };
    // Only recreate when schema changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schema]);

  return <div ref={editorRef} className="editor-panel" style={{ height: '100%' }} />;
}
