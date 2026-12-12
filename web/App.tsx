import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Bug, FlaskConical, ShieldCheck } from 'lucide-react';
import { BenchmarksView } from './components/BenchmarksView';
import { FailureTriageView } from './components/FailureTriageView';
import { GuardrailsView } from './components/GuardrailsView';
import { PipelineLabView } from './components/PipelineLabView';
import type { OverviewResponse, WorkspaceTab } from './types';

const NAV_ITEMS: { id: WorkspaceTab; label: string; icon: typeof BarChart3 }[] = [
  { id: 'benchmarks', label: 'Benchmarks', icon: BarChart3 },
  { id: 'failures', label: 'Failure Triage', icon: Bug },
  { id: 'playground', label: 'Pipeline Lab', icon: FlaskConical },
  { id: 'guardrails', label: 'Guardrails & Tests', icon: ShieldCheck },
];

const TAB_TITLES: Record<WorkspaceTab, string> = {
  benchmarks: 'Benchmarks',
  failures: 'Failure Triage',
  playground: 'Pipeline Lab',
  guardrails: 'Guardrails & Tests',
};

export function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('benchmarks');
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [triageDb, setTriageDb] = useState('');
  const [triageRecoverableOnly, setTriageRecoverableOnly] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/overview');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as OverviewResponse;
      setOverview(json);
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  function handleInspectDatabase(dbId: string) {
    setTriageDb(dbId);
    setTriageRecoverableOnly(false);
    setActiveTab('failures');
  }

  function handleInspectRecoverable() {
    setTriageDb('');
    setTriageRecoverableOnly(true);
    setActiveTab('failures');
  }

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Sidebar */}
      <aside className="w-60 shrink-0 bg-white border-r border-slate-200 flex flex-col justify-between">
        <div>
          <div className="h-14 px-5 border-b border-slate-200 flex items-center">
            <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
              Argus-SQL
            </span>
          </div>

          <nav className="p-3 space-y-1" aria-label="Workspace navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-blue-50 text-blue-800'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {overview && (
          <div className="p-4 border-t border-slate-200 text-[11px] text-slate-500 space-y-1">
            <p className="font-medium text-slate-700">Active Feedback Bundle</p>
            <p className="font-mono truncate">{overview.provenance.model_label}</p>
            <p className="font-mono">
              {overview.provenance.split_name} · {overview.provenance.git_commit}
            </p>
          </div>
        )}
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 px-8 bg-white border-b border-slate-200 flex items-center justify-between gap-8 shrink-0">
          <div className="flex items-center gap-2 text-sm text-slate-500 whitespace-nowrap">
            <span className="text-slate-400">Research Workbench</span>
            <span aria-hidden="true">/</span>
            <span className="font-semibold text-slate-900">{TAB_TITLES[activeTab]}</span>
          </div>

          <button
            type="button"
            onClick={() => {
              if (activeTab === 'guardrails') {
                loadOverview();
              } else {
                setActiveTab('guardrails');
              }
            }}
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {activeTab === 'guardrails' ? 'Refresh Metrics' : 'Verify Suite'}
          </button>
        </header>

        <main className="flex-1 p-8 max-w-[1280px] w-full">
          {loading && !overview ? (
            <div className="bg-white border border-slate-200 rounded-lg p-8 text-sm text-slate-500">
              Loading Argus-SQL benchmark artifacts...
            </div>
          ) : error && !overview ? (
            <div className="bg-red-50 border border-red-200 rounded-lg p-6 text-sm text-red-800">
              Failed to load benchmark overview: {error}
            </div>
          ) : (
            <>
              {activeTab === 'benchmarks' && overview && (
                <BenchmarksView
                  data={overview}
                  onInspectDatabase={handleInspectDatabase}
                  onInspectRecoverable={handleInspectRecoverable}
                />
              )}
              {activeTab === 'failures' && (
                <FailureTriageView
                  initialDb={triageDb}
                  initialRecoverableOnly={triageRecoverableOnly}
                />
              )}
              {activeTab === 'playground' && <PipelineLabView />}
              {activeTab === 'guardrails' && (
                <GuardrailsView onDiagnosticComplete={loadOverview} />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
