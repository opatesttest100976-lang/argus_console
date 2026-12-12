import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import type { FailureRecord, FailuresResponse } from '../types';

interface FailureTriageViewProps {
  initialDb?: string;
  initialRecoverableOnly?: boolean;
}

export function FailureTriageView({
  initialDb = '',
  initialRecoverableOnly = false,
}: FailureTriageViewProps) {
  const [dbFilter, setDbFilter] = useState(initialDb);
  const [difficultyFilter, setDifficultyFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [recoverableOnly, setRecoverableOnly] = useState(initialRecoverableOnly);
  const [search, setSearch] = useState('');

  const [data, setData] = useState<FailuresResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedQid, setSelectedQid] = useState<string | null>(null);

  useEffect(() => {
    setDbFilter(initialDb);
  }, [initialDb]);

  useEffect(() => {
    setRecoverableOnly(initialRecoverableOnly);
  }, [initialRecoverableOnly]);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams();
        if (dbFilter) params.set('db_id', dbFilter);
        if (difficultyFilter) params.set('difficulty', difficultyFilter);
        if (categoryFilter) params.set('category', categoryFilter);
        if (recoverableOnly) params.set('recoverable', 'true');
        if (search.trim()) params.set('search', search.trim());

        const res = await fetch(`/api/failures?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as FailuresResponse;
        setData(json);
        setSelectedQid((prev) => {
          if (prev && json.items.some((i) => i.question_id === prev)) return prev;
          return json.items[0]?.question_id ?? null;
        });
      } catch (err: unknown) {
        if ((err as { name?: string }).name !== 'AbortError') {
          setError(String(err));
        }
      } finally {
        setLoading(false);
      }
    }
    load();
    return () => controller.abort();
  }, [dbFilter, difficultyFilter, categoryFilter, recoverableOnly, search]);

  const selectedRecord: FailureRecord | undefined = data?.items.find(
    (item) => item.question_id === selectedQid
  );

  return (
    <div className="space-y-6">
      {/* Filter bar */}
      <section className="bg-white border border-slate-200 rounded-lg p-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          <div className="md:col-span-4 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search QID, SQL clause, invariant, or error..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div className="md:col-span-2">
            <select
              value={dbFilter}
              onChange={(e) => setDbFilter(e.target.value)}
              aria-label="Filter by database"
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:border-blue-600"
            >
              <option value="">All databases</option>
              {(data?.databases || []).map((db) => (
                <option key={db} value={db}>
                  {db}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={difficultyFilter}
              onChange={(e) => setDifficultyFilter(e.target.value)}
              aria-label="Filter by difficulty"
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:border-blue-600"
            >
              <option value="">All difficulties</option>
              <option value="simple">Simple</option>
              <option value="moderate">Moderate</option>
              <option value="challenging">Challenging</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by failure category"
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:border-blue-600"
            >
              <option value="">All categories</option>
              {(data?.categories || []).map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2 flex items-center justify-end">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={recoverableOnly}
                onChange={(e) => setRecoverableOnly(e.target.checked)}
                className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              Baseline solved
            </label>
          </div>
        </div>

        <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <span className="tabular-nums">
            Showing <strong className="text-slate-900">{data?.total ?? 0}</strong> failed Argus-SQL
            tasks from BIRD-Dev Clean
          </span>
          {(dbFilter || difficultyFilter || categoryFilter || recoverableOnly || search) && (
            <button
              type="button"
              onClick={() => {
                setDbFilter('');
                setDifficultyFilter('');
                setCategoryFilter('');
                setRecoverableOnly(false);
                setSearch('');
              }}
              className="text-blue-700 hover:text-blue-900 font-medium cursor-pointer"
            >
              Reset filters
            </button>
          )}
        </div>
      </section>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-sm text-red-800">
          Failed to load failure traces: {error}
        </div>
      )}

      {/* Master-Detail Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left list */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 text-xs font-medium text-slate-500 flex items-center justify-between">
            <span>Failed Tasks</span>
            <span className="font-mono tabular-nums">{data?.total ?? 0}</span>
          </div>

          {loading ? (
            <div className="p-6 text-sm text-slate-500">Loading failure traces...</div>
          ) : !data || data.items.length === 0 ? (
            <div className="p-6 text-sm text-slate-500">
              No failed tasks match the current filter criteria.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[680px] overflow-y-auto">
              {data.items.map((item) => {
                const isSelected = item.question_id === selectedQid;
                return (
                  <button
                    key={item.question_id}
                    type="button"
                    onClick={() => setSelectedQid(item.question_id)}
                    className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                      isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-900">
                        QID {item.question_id} · {item.db_id}
                      </span>
                      <span className="text-[11px] text-slate-500 capitalize">
                        {item.difficulty}
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-slate-600 truncate">
                      {item.sub_signature}
                    </p>
                    <div className="mt-1 text-[11px] text-slate-500 flex items-center gap-2">
                      <span>{item.selected_strategy || 'unknown strategy'}</span>
                      {item.baseline_solved_by.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-700 font-medium">
                            Solved by {item.baseline_solved_by.length} baseline
                            {item.baseline_solved_by.length > 1 ? 's' : ''}
                          </span>
                        </>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right detail inspector */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6">
          {!selectedRecord ? (
            <p className="text-sm text-slate-500">Select a failed task to inspect its SQL trace.</p>
          ) : (
            <div className="space-y-6">
              <div className="border-b border-slate-200 pb-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-base font-semibold text-slate-900 font-mono">
                    QID {selectedRecord.question_id} · {selectedRecord.db_id}
                  </h3>
                  <span className="text-xs text-slate-500 tabular-nums font-mono">
                    {selectedRecord.difficulty} · {selectedRecord.latency_ms.toFixed(0)} ms ·{' '}
                    {selectedRecord.total_tokens.toLocaleString()} tok
                  </span>
                </div>
                <p className="mt-2 text-xs text-slate-600">
                  <span className="font-medium text-slate-800">Sub-signature:</span>{' '}
                  <span className="font-mono">{selectedRecord.sub_signature}</span>
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  <span className="font-medium text-slate-800">Recommended action:</span>{' '}
                  {selectedRecord.recommended_fix}
                </p>
                {selectedRecord.invariant_codes && selectedRecord.invariant_codes.length > 0 && (
                  <p className="mt-1 text-xs text-amber-800 font-mono">
                    Flagged invariants: {selectedRecord.invariant_codes.join(', ')}
                  </p>
                )}
                {selectedRecord.error_summary && (
                  <p className="mt-1 text-xs text-red-700 font-mono">
                    Error: {selectedRecord.error_summary}
                  </p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-xs font-semibold text-slate-700">
                    Argus-SQL Predicted SQL ({selectedRecord.selected_strategy || 'default'}
                    {selectedRecord.was_repaired ? ', repaired' : ''})
                  </h4>
                </div>
                <pre className="p-4 bg-slate-950 text-slate-100 rounded-md text-xs overflow-x-auto leading-relaxed">
                  <code>{selectedRecord.predicted_sql || '-- No SQL recorded'}</code>
                </pre>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-slate-700 mb-3">
                  Cross-System Comparison on QID {selectedRecord.question_id}
                </h4>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-md">
                  {selectedRecord.baselines.map((base) => (
                    <details key={base.system_name} className="group">
                      <summary className="px-4 py-2.5 flex items-center justify-between text-xs cursor-pointer hover:bg-slate-50 list-none">
                        <span className="font-mono font-medium text-slate-800">
                          {base.system_name}
                        </span>
                        <span className="flex items-center gap-3 font-mono tabular-nums">
                          <span
                            className={
                              base.ex_correct
                                ? 'text-emerald-700 font-semibold'
                                : 'text-red-700'
                            }
                          >
                            {base.ex_correct ? 'EX PASS' : base.failure_category}
                          </span>
                          <span className="text-slate-400">{base.latency_ms.toFixed(0)} ms</span>
                        </span>
                      </summary>
                      <div className="px-4 pb-3 pt-1 bg-slate-50 border-t border-slate-100">
                        <pre className="p-3 bg-white border border-slate-200 rounded text-[11px] text-slate-800 overflow-x-auto leading-relaxed">
                          <code>{base.predicted_sql || '-- No SQL recorded'}</code>
                        </pre>
                      </div>
                    </details>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
