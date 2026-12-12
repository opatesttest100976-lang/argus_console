import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { OverviewResponse } from '../types';

interface BenchmarksViewProps {
  data: OverviewResponse;
  onInspectDatabase: (dbId: string) => void;
  onInspectRecoverable: () => void;
}

export function BenchmarksView({
  data,
  onInspectDatabase,
  onInspectRecoverable,
}: BenchmarksViewProps) {
  const [selectedLiveSuite, setSelectedLiveSuite] = useState<string>(
    data.liveSuites[0]?.suite_name || 'BIRD-Dev Clean'
  );
  const [selectedDiagSuite, setSelectedDiagSuite] = useState<string>(
    data.diagnosticSuites[0]?.suite_name || 'Mini-BIRD Clean'
  );

  const activeLiveSuite =
    data.liveSuites.find((s) => s.suite_name === selectedLiveSuite) || data.liveSuites[0];
  const activeDiagSuite =
    data.diagnosticSuites.find((s) => s.suite_name === selectedDiagSuite) ||
    data.diagnosticSuites[0];

  const cleanSuite = data.liveSuites.find((s) => s.suite_name === 'BIRD-Dev Clean');
  const argusRow = cleanSuite?.summaries.find((s) => s.system_name === 'Argus-SQL');
  const b0Row = cleanSuite?.summaries.find((s) => s.system_name === 'B0_RawDDL');
  const exGain =
    argusRow && b0Row ? (argusRow.ex_overall - b0Row.ex_overall).toFixed(1) : '0.0';

  return (
    <div className="space-y-8">
      {/* Summary KPI strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 border border-slate-200 rounded-lg overflow-hidden">
        <div className="bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Argus-SQL Clean EX</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {argusRow ? `${argusRow.ex_overall.toFixed(1)}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            +{exGain} pts vs B0 RawDDL · N={argusRow?.total_tasks ?? 0}
          </p>
        </div>

        <div className="bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Clean R-VES Score</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {argusRow ? argusRow.r_ves_overall.toFixed(1) : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            Challenging EX {argusRow ? `${argusRow.ex_challenging.toFixed(1)}%` : '—'}
          </p>
        </div>

        <div className="bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Cross-System Oracle Ceiling</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {data.oracleSummary.oraclePct.toFixed(1)}%
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {data.oracleSummary.oracleCorrect} of {data.oracleSummary.totalTasks} solved by at least one pipeline
          </p>
        </div>

        <div className="bg-white p-5 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">Recoverable Baseline Gaps</p>
            <p className="mt-2 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {data.oracleSummary.recoverableGaps}
            </p>
          </div>
          <button
            type="button"
            onClick={onInspectRecoverable}
            className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900 transition-colors cursor-pointer w-fit"
          >
            Inspect recoverable QIDs
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </section>

      {/* Live BIRD Mini-Dev Leaderboard */}
      <section className="bg-white border border-slate-200 rounded-lg">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Live Public BIRD Mini-Dev Evaluation
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {data.provenance.model_label} · {data.provenance.split_name} · commit{' '}
              <span className="font-mono">{data.provenance.git_commit}</span>
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            {data.liveSuites.map((suite) => (
              <button
                key={suite.suite_name}
                type="button"
                onClick={() => setSelectedLiveSuite(suite.suite_name)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedLiveSuite === suite.suite_name
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {suite.suite_name}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-3 pl-6 pr-4">System</th>
                <th className="py-3 px-4 text-right">Tasks</th>
                <th className="py-3 px-4 text-right">EX (%)</th>
                <th className="py-3 px-4 text-right">Simple</th>
                <th className="py-3 px-4 text-right">Moderate</th>
                <th className="py-3 px-4 text-right">Challenging</th>
                <th className="py-3 px-4 text-right">R-VES</th>
                <th className="py-3 px-4 text-right">p50 (ms)</th>
                <th className="py-3 pl-4 pr-6 text-right">Mean Tokens</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {activeLiveSuite?.summaries.map((row) => {
                const isArgus = row.system_name === 'Argus-SQL';
                return (
                  <tr
                    key={row.system_name}
                    className={
                      isArgus
                        ? 'bg-blue-50/40 font-medium text-slate-900'
                        : 'hover:bg-slate-50/80 text-slate-700'
                    }
                  >
                    <td className="py-3 pl-6 pr-4 font-mono text-xs text-slate-900">
                      {row.system_name}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                      {row.total_tasks}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {row.ex_overall.toFixed(1)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                      {row.ex_simple.toFixed(1)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                      {row.ex_moderate.toFixed(1)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                      {row.ex_challenging.toFixed(1)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                      {row.r_ves_overall.toFixed(1)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-600">
                      {row.median_latency_ms.toFixed(0)}
                    </td>
                    <td className="py-3 pl-4 pr-6 text-right font-mono tabular-nums text-xs text-slate-600">
                      {Math.round(row.mean_tokens).toLocaleString()}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Per-database accuracy and failure clusters */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-6">
          <div className="flex items-baseline justify-between gap-4 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Per-Database Accuracy (Argus-SQL Clean)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Sorted ascending by EX% to highlight primary bottlenecks. Select a database to triage failures.
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {data.perDatabase.map((db) => {
              const barColor =
                db.ex_pct < 65
                  ? 'bg-red-600'
                  : db.ex_pct < 75
                    ? 'bg-amber-600'
                    : 'bg-blue-700';
              return (
                <button
                  key={db.db_id}
                  type="button"
                  onClick={() => onInspectDatabase(db.db_id)}
                  className="w-full text-left group py-1.5 px-2 -mx-2 rounded hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-mono text-slate-800 group-hover:text-blue-700 transition-colors">
                      {db.db_id}
                    </span>
                    <span className="font-mono tabular-nums text-slate-600">
                      <span className="font-semibold text-slate-900">{db.ex_pct.toFixed(1)}%</span>
                      {' · '}
                      {db.correct}/{db.tasks} ({db.failed} failed)
                    </span>
                  </div>
                  <div className="h-2 w-full bg-slate-100 rounded-xs overflow-hidden">
                    <div
                      className={`h-full ${barColor} transition-all`}
                      style={{ width: `${Math.min(100, db.ex_pct)}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-6">
          <h2 className="text-base font-semibold text-slate-900">
            Ranked Failure Clusters (Argus-SQL Clean)
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 mb-4">
            Automated sub-signature grouping mapped to target Argus-SQL engineering actions.
          </p>

          <div className="divide-y divide-slate-100">
            {data.failureClusters.map((cluster) => (
              <div key={`${cluster.category}-${cluster.subSignature}`} className="py-3 first:pt-0 last:pb-0">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-mono text-xs font-medium text-slate-900 break-all">
                    {cluster.subSignature}
                  </span>
                  <span className="font-mono tabular-nums text-xs font-semibold text-red-700 shrink-0">
                    {cluster.count} {cluster.count === 1 ? 'task' : 'tasks'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600">{cluster.recommendedFix}</p>
                <p className="mt-1 text-[11px] text-slate-500 font-mono">
                  DBs: {cluster.dbs.slice(0, 4).join(', ')}
                  {cluster.dbs.length > 4 ? ` +${cluster.dbs.length - 4}` : ''}
                  {' · '}Sample QIDs: {cluster.sampleQids.join(', ')}
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Diagnostic Mini-BIRD & Ablation Suites */}
      <section className="bg-white border border-slate-200 rounded-lg">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Hermetic Mini-BIRD Diagnostic & Leave-One-Out Ablations
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Loaded from results/diagnostic_benchmark.json · 24 Clean + 24 Voice-BIRD tasks
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md overflow-x-auto">
            {data.diagnosticSuites.map((suite) => (
              <button
                key={suite.suite_name}
                type="button"
                onClick={() => setSelectedDiagSuite(suite.suite_name)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedDiagSuite === suite.suite_name
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {suite.suite_name}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-3 pl-6 pr-4">System / Ablation</th>
                <th className="py-3 px-4 text-right">EX (%)</th>
                <th className="py-3 px-4 text-right">Simple</th>
                <th className="py-3 px-4 text-right">Moderate</th>
                <th className="py-3 px-4 text-right">Challenging</th>
                <th className="py-3 px-4 text-right">R-VES</th>
                <th className="py-3 pl-4 pr-6 text-right">Mean Tokens</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {activeDiagSuite?.summaries.map((row) => {
                const isArgus = row.system_name === 'Argus-SQL';
                return (
                  <tr
                    key={row.system_name}
                    className={
                      isArgus
                        ? 'bg-blue-50/40 font-medium text-slate-900'
                        : 'hover:bg-slate-50/80 text-slate-700'
                    }
                  >
                    <td className="py-3 pl-6 pr-4 font-mono text-xs text-slate-900">
                      {row.system_name}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {row.ex_overall.toFixed(1)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                      {row.ex_simple.toFixed(1)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                      {row.ex_moderate.toFixed(1)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                      {row.ex_challenging.toFixed(1)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                      {row.r_ves_overall.toFixed(1)}
                    </td>
                    <td className="py-3 pl-4 pr-6 text-right font-mono tabular-nums text-xs text-slate-600">
                      {Math.round(row.mean_tokens).toLocaleString()}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
