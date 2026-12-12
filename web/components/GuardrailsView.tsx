import { useState } from 'react';
import { Play } from 'lucide-react';
import type { ToolRunResponse } from '../types';

interface GuardrailsViewProps {
  onDiagnosticComplete: () => void;
}

const TOOLS = [
  {
    action: 'guardrails',
    title: 'Clean-Room & AST Guardrail Audit',
    command: 'PYTHONPATH=src python3 -m argus_sql.guardrails.cli --verify-all',
    description:
      'Scans source files, JSON artifacts, and LaTeX manuscripts for clean-room compliance, AST line budgets, typing coverage, and comment density.',
  },
  {
    action: 'tests',
    title: 'Hermetic Unit Test Suite',
    command: 'PYTHONPATH=src python3 -m unittest discover -s src -p "*_test.py" -v',
    description:
      'Executes all co-located package unit tests across contracts, linking, sandbox, verification, pipelines, evaluation, adapters, and guardrails.',
  },
  {
    action: 'diagnostic',
    title: 'Reproduce Mini-BIRD & Ablation Tables',
    command: 'PYTHONPATH=src python3 -m argus_sql.evaluation.cli --mode diagnostic',
    description:
      'Materializes clean-room SQLite databases, evaluates B0..B4 + Argus-SQL + 5 ablations on 48 Clean/Voice tasks, and updates JSON & LaTeX tables.',
  },
] as const;

export function GuardrailsView({ onDiagnosticComplete }: GuardrailsViewProps) {
  const [runningAction, setRunningAction] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, ToolRunResponse>>({});
  const [activeLogKey, setActiveLogKey] = useState<string | null>(null);

  async function runTool(action: string) {
    setRunningAction(action);
    try {
      const res = await fetch('/api/tools/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const json = (await res.json()) as ToolRunResponse;
      setResults((prev) => ({ ...prev, [action]: json }));
      setActiveLogKey(action);
      if (action === 'diagnostic' && json.passed) {
        onDiagnosticComplete();
      }
    } catch (err) {
      setResults((prev) => ({
        ...prev,
        [action]: {
          action,
          label: action,
          exitCode: 1,
          passed: false,
          durationMs: 0,
          stdout: '',
          stderr: String(err),
        },
      }));
      setActiveLogKey(action);
    } finally {
      setRunningAction(null);
    }
  }

  const activeResult = activeLogKey ? results[activeLogKey] : null;

  return (
    <div className="space-y-6">
      <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {TOOLS.map((tool) => {
          const outcome = results[tool.action];
          const isRunning = runningAction === tool.action;
          return (
            <div
              key={tool.action}
              className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">{tool.title}</h3>
                  {outcome && (
                    <span
                      className={`text-xs font-mono font-semibold ${
                        outcome.passed ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {outcome.passed ? 'PASS' : `FAIL (${outcome.exitCode})`}
                    </span>
                  )}
                </div>
                <p className="mt-2 text-xs text-slate-600 leading-relaxed">{tool.description}</p>
                <p className="mt-3 p-2.5 bg-slate-50 border border-slate-200 rounded font-mono text-[11px] text-slate-700 break-all">
                  {tool.command}
                </p>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {outcome ? `${(outcome.durationMs / 1000).toFixed(2)}s` : 'Not run yet'}
                </span>
                <button
                  type="button"
                  disabled={runningAction !== null}
                  onClick={() => runTool(tool.action)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Play className="w-3 h-3" />
                  {isRunning ? 'Running...' : 'Run'}
                </button>
              </div>
            </div>
          );
        })}
      </section>

      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
          <h3 className="text-sm font-semibold text-slate-900">
            {activeResult ? `Command Output · ${activeResult.label}` : 'Command Output'}
          </h3>
          {activeResult && (
            <span className="text-xs font-mono tabular-nums text-slate-500">
              Exit {activeResult.exitCode} · {(activeResult.durationMs / 1000).toFixed(2)}s
            </span>
          )}
        </div>

        {!activeResult ? (
          <div className="p-6 text-xs text-slate-500">
            Run any verification command above to inspect live Python stdout and stderr output.
          </div>
        ) : (
          <pre className="p-5 bg-slate-950 text-slate-100 text-xs overflow-x-auto max-h-[520px] overflow-y-auto leading-relaxed">
            <code>
              {[activeResult.stdout, activeResult.stderr].filter(Boolean).join('\n') ||
                '(No output emitted)'}
            </code>
          </pre>
        )}
      </section>
    </div>
  );
}
