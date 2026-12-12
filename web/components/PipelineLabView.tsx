import { useEffect, useState } from 'react';
import { Play } from 'lucide-react';
import type {
  MiniTaskPreset,
  PlaygroundPresetsResponse,
  PlaygroundRunResponse,
} from '../types';

export function PipelineLabView() {
  const [presets, setPresets] = useState<PlaygroundPresetsResponse | null>(null);
  const [presetsError, setPresetsError] = useState('');

  const [dbId, setDbId] = useState('schools_mini');
  const [question, setQuestion] = useState(
    'What is the total free_meals for districts in state California?'
  );
  const [evidence, setEvidence] = useState('');
  const [simulateVoice, setSimulateVoice] = useState(false);
  const [enableVoiceCanon, setEnableVoiceCanon] = useState(true);
  const [enableValueGrounding, setEnableValueGrounding] = useState(true);
  const [enableFkClosure, setEnableFkClosure] = useState(true);
  const [enableSemanticVerifier, setEnableSemanticVerifier] = useState(true);

  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState('');
  const [result, setResult] = useState<PlaygroundRunResponse | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/playground/presets')
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<PlaygroundPresetsResponse>;
      })
      .then((json) => {
        if (!active) return;
        setPresets(json);
        const defaultTask = json.tasks.find((t) => t.question_id === 'mb_09') || json.tasks[0];
        if (defaultTask) {
          setDbId(defaultTask.db_id);
          setQuestion(defaultTask.question);
          setEvidence(defaultTask.evidence);
        }
      })
      .catch((err) => {
        if (active) setPresetsError(String(err));
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleRun(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!question.trim()) return;
    setRunning(true);
    setRunError('');
    try {
      const res = await fetch('/api/playground/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          db_id: dbId,
          question,
          evidence,
          simulate_voice: simulateVoice,
          enable_voice_canonicalizer: enableVoiceCanon,
          enable_value_grounding: enableValueGrounding,
          enable_fk_closure: enableFkClosure,
          enable_semantic_verifier: enableSemanticVerifier,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }
      setResult(json as PlaygroundRunResponse);
    } catch (err) {
      setRunError(String(err));
    } finally {
      setRunning(false);
    }
  }

  function applyPreset(task: MiniTaskPreset) {
    setDbId(task.db_id);
    setQuestion(simulateVoice ? task.voice_question : task.question);
    setEvidence(task.evidence);
  }

  const activeSchema = presets?.schemas.find((s) => s.db_id === dbId);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Input & Ablation Controls */}
        <form
          onSubmit={handleRun}
          className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-5"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Live Python Pipeline Sandbox
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Runs the real Argus-SQL Python 3.11 pipeline and read-only SQLite sandbox against clean-room Mini-BIRD databases.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="lab-db"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Target Database
              </label>
              <select
                id="lab-db"
                value={dbId}
                onChange={(e) => setDbId(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-blue-600"
              >
                <option value="schools_mini">schools_mini</option>
                <option value="finance_mini">finance_mini</option>
                <option value="clinical_mini">clinical_mini</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="lab-preset"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Load Mini-BIRD Task Preset
              </label>
              <select
                id="lab-preset"
                defaultValue=""
                onChange={(e) => {
                  const found = presets?.tasks.find((t) => t.question_id === e.target.value);
                  if (found) applyPreset(found);
                }}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:border-blue-600"
              >
                <option value="">Choose a benchmark task...</option>
                {(presets?.tasks || []).map((t) => (
                  <option key={t.question_id} value={t.question_id}>
                    {t.question_id} ({t.difficulty}, {t.db_id}) — {t.question.slice(0, 48)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="lab-question"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Natural Language or Spoken Question
            </label>
            <textarea
              id="lab-question"
              rows={2}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div>
            <label
              htmlFor="lab-evidence"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Optional Domain Evidence / Formula Hint
            </label>
            <input
              id="lab-evidence"
              type="text"
              value={evidence}
              onChange={(e) => setEvidence(e.target.value)}
              placeholder="e.g. free meal rate = free_meals / enrollment"
              className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
            />
          </div>

          {/* Ablation switches */}
          <div className="pt-2 border-t border-slate-100">
            <p className="text-xs font-medium text-slate-700 mb-2.5">
              Input & Component Ablation Switches
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-slate-700">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={simulateVoice}
                  onChange={(e) => setSimulateVoice(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700"
                />
                Inject Voice-BIRD ASR perturbation
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableVoiceCanon}
                  onChange={(e) => setEnableVoiceCanon(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700"
                />
                Stage 1: Voice Canonicalizer
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableValueGrounding}
                  onChange={(e) => setEnableValueGrounding(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700"
                />
                Stage 2a: 3-Gram Value Grounding
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableFkClosure}
                  onChange={(e) => setEnableFkClosure(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700"
                />
                Stage 2b: Steiner FK Closure
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableSemanticVerifier}
                  onChange={(e) => setEnableSemanticVerifier(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700"
                />
                Stage 4: Semantic Verifier & Repair
              </label>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-xs text-slate-500">
              {presetsError ? `Preset warning: ${presetsError}` : 'Read-only SQLite authorizer active'}
            </span>
            <button
              type="submit"
              disabled={running || !question.trim()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              {running ? 'Executing Python...' : 'Run Pipeline'}
            </button>
          </div>
        </form>

        {/* Active Schema Reference */}
        <aside className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6">
          <h3 className="text-sm font-semibold text-slate-900 font-mono">{dbId}</h3>
          <p className="mt-0.5 text-xs text-slate-500 mb-4">
            Physical tables, columns, and foreign-key edges materialized in SQLite.
          </p>

          {!activeSchema ? (
            <p className="text-xs text-slate-500">Loading schema...</p>
          ) : (
            <div className="space-y-4">
              {activeSchema.tables.map((tbl) => (
                <div key={tbl.name} className="border-t border-slate-100 pt-3 first:border-t-0 first:pt-0">
                  <p className="text-xs font-mono font-semibold text-slate-900">{tbl.name}</p>
                  <p className="mt-1 text-[11px] font-mono text-slate-600 leading-relaxed">
                    {tbl.columns
                      .map((c) => `${c.name}${c.is_primary_key ? ' (PK)' : ''}: ${c.dtype}`)
                      .join(', ')}
                  </p>
                </div>
              ))}

              {activeSchema.foreign_keys.length > 0 && (
                <div className="border-t border-slate-200 pt-3">
                  <p className="text-xs font-medium text-slate-700 mb-1.5">Foreign Keys</p>
                  <ul className="space-y-1 text-[11px] font-mono text-slate-600">
                    {activeSchema.foreign_keys.map((fk, idx) => (
                      <li key={idx}>
                        {fk.from_table}.{fk.from_column} → {fk.to_table}.{fk.to_column}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </aside>
      </div>

      {runError && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-sm text-red-800">
          {runError}
        </div>
      )}

      {/* Stage-by-Stage Trace Output */}
      {result && (
        <div className="space-y-6">
          {/* Stage 1 & 2 */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white border border-slate-200 rounded-lg p-5">
              <h3 className="text-sm font-semibold text-slate-900">
                Stage 1. Voice & Intent Canonicalization
              </h3>
              <dl className="mt-3 space-y-2 text-xs">
                <div>
                  <dt className="text-slate-500">Input utterance</dt>
                  <dd className="mt-0.5 text-slate-800">{result.input_question}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Canonicalized question</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {result.stage1_intent.canonical_question}
                  </dd>
                </div>
                <div className="pt-1 flex flex-wrap gap-x-4 gap-y-1 text-slate-600 font-mono">
                  <span>Complexity: {result.stage1_intent.complexity}</span>
                  <span>Arity: {result.stage1_intent.expected_projection_arity}</span>
                  <span>Disfluencies stripped: {result.stage1_intent.disfluencies_removed}</span>
                  <span>
                    Float division: {result.stage1_intent.requires_floating_division ? 'yes' : 'no'}
                  </span>
                </div>
              </dl>
            </section>

            <section className="bg-white border border-slate-200 rounded-lg p-5">
              <h3 className="text-sm font-semibold text-slate-900">
                Stage 2. Value Grounding & FK Closure
              </h3>
              <dl className="mt-3 space-y-2 text-xs">
                <div>
                  <dt className="text-slate-500">Selected tables</dt>
                  <dd className="mt-0.5 font-mono text-slate-900">
                    {result.stage2_linking.selected_tables.join(', ') || 'none'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">FK bridge tables recovered</dt>
                  <dd className="mt-0.5 font-mono text-blue-700 font-medium">
                    {result.stage2_linking.bridge_tables_added.length > 0
                      ? result.stage2_linking.bridge_tables_added.join(', ')
                      : 'None needed'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">3-gram cell matches</dt>
                  <dd className="mt-0.5 font-mono text-slate-800">
                    {result.stage2_linking.value_matches.length > 0
                      ? result.stage2_linking.value_matches
                          .map(
                            (m) =>
                              `${m.table}.${m.column}='${m.matched_value}' (span '${m.query_span}', sim ${m.similarity})`
                          )
                          .join(' · ')
                      : 'No cell literal overrides triggered'}
                  </dd>
                </div>
              </dl>
            </section>
          </div>

          {/* Argus-SQL vs B0_RawDDL Side-by-Side */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Argus-SQL Output
                </h3>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {result.argus_prediction.latency_ms} ms · {result.argus_prediction.total_tokens}{' '}
                  tok · {result.argus_prediction.outcome.succeeded ? 'EXEC OK' : 'EXEC ERROR'}
                </span>
              </div>

              <pre className="p-4 bg-slate-950 text-slate-100 rounded-md text-xs overflow-x-auto leading-relaxed">
                <code>{result.argus_prediction.final_sql}</code>
              </pre>

              {result.argus_prediction.outcome.succeeded ? (
                <div className="overflow-x-auto border border-slate-200 rounded-md">
                  <table className="w-full text-left text-xs font-mono">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                        {result.argus_prediction.outcome.column_names.map((col, idx) => (
                          <th key={idx} className="py-2 px-3 font-medium">
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {result.argus_prediction.outcome.rows.map((row, rIdx) => (
                        <tr key={rIdx}>
                          {row.map((cell, cIdx) => (
                            <td key={cIdx} className="py-2 px-3 text-slate-900 tabular-nums">
                              {cell === null ? 'NULL' : String(cell)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-xs font-mono text-red-700">
                  {result.argus_prediction.outcome.error_message}
                </p>
              )}
            </section>

            <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  B0 RawDDL Baseline Output
                </h3>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {result.baseline_b0.latency_ms} ms · {result.baseline_b0.total_tokens} tok ·{' '}
                  {result.baseline_b0.outcome.succeeded ? 'EXEC OK' : 'EXEC ERROR'}
                </span>
              </div>

              <pre className="p-4 bg-slate-100 text-slate-800 border border-slate-200 rounded-md text-xs overflow-x-auto leading-relaxed">
                <code>{result.baseline_b0.final_sql}</code>
              </pre>

              {result.baseline_b0.outcome.succeeded ? (
                <div className="overflow-x-auto border border-slate-200 rounded-md">
                  <table className="w-full text-left text-xs font-mono">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                        {result.baseline_b0.outcome.column_names.map((col, idx) => (
                          <th key={idx} className="py-2 px-3 font-medium">
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {result.baseline_b0.outcome.rows.map((row, rIdx) => (
                        <tr key={rIdx}>
                          {row.map((cell, cIdx) => (
                            <td key={cIdx} className="py-2 px-3 text-slate-900 tabular-nums">
                              {cell === null ? 'NULL' : String(cell)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-xs font-mono text-red-700">
                  {result.baseline_b0.outcome.error_message}
                </p>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
