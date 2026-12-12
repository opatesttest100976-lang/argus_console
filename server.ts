import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import express, { type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';

const execFileAsync = promisify(execFile);
const REPO_ROOT = process.cwd();
const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';

interface RawTaskRecord {
  question_id: string;
  db_id: string;
  difficulty: string;
  is_voice: boolean;
  ex_correct: boolean;
  r_ves_score: number;
  latency_ms: number;
  total_tokens: number;
  failure_category: string;
  predicted_sql?: string;
  error_summary?: string;
  invariant_codes?: string[];
  was_repaired?: boolean;
  selected_strategy?: string;
}

interface RawSummary {
  system_name: string;
  total_tasks: number;
  ex_overall: number;
  ex_simple: number;
  ex_moderate: number;
  ex_challenging: number;
  r_ves_overall: number;
  median_latency_ms: number;
  p95_latency_ms: number;
  mean_tokens: number;
  failure_counts: [string, number][];
}

interface RawSuite {
  suite_name: string;
  summaries: RawSummary[];
  records_by_system?: Record<string, RawTaskRecord[]> | [string, RawTaskRecord[]][];
}

interface RawFeedbackBundle {
  schema_version: string;
  created_utc: string;
  provider: string;
  model_label: string;
  split_name: string;
  git_commit: string;
  payload_sha256?: string;
  suites: RawSuite[];
}

interface ParsedBundleCache {
  mtimeMs: number;
  bundle: RawFeedbackBundle;
  recordsBySuiteAndSystem: Map<string, Map<string, RawTaskRecord[]>>;
}

let feedbackCache: ParsedBundleCache | null = null;

function normalizeRecordsBySystem(
  raw: RawSuite['records_by_system']
): Map<string, RawTaskRecord[]> {
  const map = new Map<string, RawTaskRecord[]>();
  if (!raw) return map;
  if (Array.isArray(raw)) {
    for (const entry of raw) {
      if (Array.isArray(entry) && entry.length === 2 && typeof entry[0] === 'string') {
        map.set(entry[0], Array.isArray(entry[1]) ? entry[1] : []);
      }
    }
  } else if (typeof raw === 'object') {
    for (const [sys, recs] of Object.entries(raw)) {
      map.set(sys, Array.isArray(recs) ? recs : []);
    }
  }
  return map;
}

async function loadFeedbackBundle(): Promise<ParsedBundleCache> {
  const bundlePath = path.join(REPO_ROOT, 'results', 'feedback', 'bird_feedback_bundle.json');
  const stat = await fs.stat(bundlePath);
  if (feedbackCache && feedbackCache.mtimeMs === stat.mtimeMs) {
    return feedbackCache;
  }
  const rawText = await fs.readFile(bundlePath, 'utf-8');
  const bundle = JSON.parse(rawText) as RawFeedbackBundle;
  const recordsBySuiteAndSystem = new Map<string, Map<string, RawTaskRecord[]>>();
  for (const suite of bundle.suites || []) {
    recordsBySuiteAndSystem.set(
      suite.suite_name,
      normalizeRecordsBySystem(suite.records_by_system)
    );
  }
  feedbackCache = { mtimeMs: stat.mtimeMs, bundle, recordsBySuiteAndSystem };
  return feedbackCache;
}

async function loadDiagnosticBenchmark(): Promise<{ suites: RawSuite[] }> {
  const diagPath = path.join(REPO_ROOT, 'results', 'diagnostic_benchmark.json');
  const rawText = await fs.readFile(diagPath, 'utf-8');
  const parsed = JSON.parse(rawText) as { suites: RawSuite[] };
  return {
    suites: (parsed.suites || []).map((s) => ({
      suite_name: s.suite_name,
      summaries: s.summaries || [],
    })),
  };
}

function classifySubSignature(rec: RawTaskRecord): { subSignature: string; recommendedFix: string } {
  const err = (rec.error_summary || '').toLowerCase();
  if (rec.failure_category === 'SYNTAX_OR_JOIN_KEY_ERROR') {
    if (err.includes('no such table')) {
      return {
        subSignature: 'MISSING_SCHEMA_TABLE',
        recommendedFix: 'Raise FK hop cap or table lexical weight in fk_schema_linker.py.',
      };
    }
    if (err.includes('no such column') || err.includes('ambiguous column')) {
      return {
        subSignature: 'MISSING_OR_AMBIGUOUS_COLUMN',
        recommendedFix: 'Increase column top-k retention or table-alias rules in linking/.',
      };
    }
    if (err.includes('syntax error') || err.includes('incomplete input')) {
      return {
        subSignature: 'SQLITE_SYNTAX_ERROR',
        recommendedFix: 'Add deterministic dialect rewrite in verification/sql_repairer.py.',
      };
    }
    return {
      subSignature: 'EXECUTION_RUNTIME_ERROR',
      recommendedFix: 'Inspect error_summary and add sandbox execution fallback repair.',
    };
  }
  if (rec.failure_category === 'EMPTY_RESULT_VALUE_DRIFT') {
    return {
      subSignature: 'EMPTY_PREDICTED_RESULT',
      recommendedFix: 'Expand 3-gram cell literal top-k or case-insensitive match in linking/.',
    };
  }
  if (rec.invariant_codes && rec.invariant_codes.length > 0) {
    return {
      subSignature: `INVARIANT_FLAGGED:${rec.invariant_codes.join(',')}`,
      recommendedFix: 'Strengthen consensus penalty or algebraic repair in verification/.',
    };
  }
  return {
    subSignature: 'UNFLAGGED_LOGIC_OR_AGGREGATION_DRIFT',
    recommendedFix: 'Compare predicted_sql against domain formulas; add new SQLite invariant.',
  };
}

function runPythonJson(script: string, stdinPayload: unknown): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const child = spawn('python3', ['-c', script], {
      cwd: REPO_ROOT,
      env: { ...process.env, PYTHONPATH: path.join(REPO_ROOT, 'src') },
    });

    let stdout = '';
    let stderr = '';

    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      reject(new Error('Python pipeline execution timed out after 30s.'));
    }, 30000);

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf-8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf-8');
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        reject(new Error(stderr.trim() || `Python exited with code ${code}`));
        return;
      }
      try {
        resolve(JSON.parse(stdout));
      } catch (parseErr) {
        reject(new Error(`Invalid JSON from Python bridge: ${String(parseErr)}`));
      }
    });

    child.stdin.write(JSON.stringify(stdinPayload));
    child.stdin.end();
  });
}

const PYTHON_PRESETS_SCRIPT = `
import json, pathlib, tempfile
from argus_sql.evaluation.mini_bird_databases import materialize_mini_bird_databases
from argus_sql.evaluation.mini_bird_tasks import build_mini_bird_clean_tasks, build_voice_bird_tasks

with tempfile.TemporaryDirectory() as tmp:
    schemas, _ = materialize_mini_bird_databases(pathlib.Path(tmp))
    clean_tasks = build_mini_bird_clean_tasks()
    voice_by_id = {t.question_id.replace("_voice", ""): t.question for t in build_voice_bird_tasks()}
    schema_out = []
    for db_id, schema in schemas.items():
        schema_out.append({
            "db_id": db_id,
            "tables": [
                {
                    "name": tbl.name,
                    "columns": [
                        {"name": col.name, "dtype": col.data_type, "is_primary_key": col.is_primary_key}
                        for col in tbl.columns
                    ],
                }
                for tbl in schema.tables
            ],
            "foreign_keys": [
                {
                    "from_table": fk.source_table,
                    "from_column": fk.source_column,
                    "to_table": fk.target_table,
                    "to_column": fk.target_column,
                }
                for fk in schema.foreign_keys
            ],
        })
    tasks_out = [
        {
            "question_id": t.question_id,
            "db_id": t.db_id,
            "difficulty": t.difficulty.value,
            "question": t.question,
            "voice_question": voice_by_id.get(t.question_id, t.question),
            "evidence": t.evidence,
            "gold_sql": t.gold_sql,
        }
        for t in clean_tasks
    ]
    print(json.dumps({"schemas": schema_out, "tasks": tasks_out}))
`;

const PYTHON_RUN_PIPELINE_SCRIPT = `
import json, pathlib, sys, tempfile
from argus_sql.adapters.deterministic_synthesizer import SchemaGuidedDiagnosticSynthesizer
from argus_sql.contracts.types import NLQueryTask, QueryDifficulty
from argus_sql.evaluation.bird_loader import perturb_task_for_voice
from argus_sql.evaluation.mini_bird_databases import materialize_mini_bird_databases
from argus_sql.linking.fk_schema_linker import link_schema_with_fk_closure
from argus_sql.linking.intent_canonicalizer import canonicalize_intent
from argus_sql.linking.types import SchemaLinkerConfig
from argus_sql.linking.value_retriever import CellValueRetriever
from argus_sql.pipelines.argus_pipeline import ArgusSQLPipeline
from argus_sql.pipelines.baseline_pipelines import RawDDLPipeline
from argus_sql.pipelines.types import ArgusAblationConfig
from argus_sql.sandbox.sqlite_sandbox import SQLiteReadOnlySandbox
from argus_sql.sandbox.types import SandboxPolicy

payload = json.loads(sys.stdin.read())
db_id = str(payload.get("db_id", "schools_mini"))
question = str(payload.get("question", "")).strip()
evidence = str(payload.get("evidence", "")).strip()
simulate_voice = bool(payload.get("simulate_voice", False))
enable_voice_canonicalizer = bool(payload.get("enable_voice_canonicalizer", True))
enable_value_grounding = bool(payload.get("enable_value_grounding", True))
enable_fk_closure = bool(payload.get("enable_fk_closure", True))
enable_semantic_verifier = bool(payload.get("enable_semantic_verifier", True))

if not question:
    raise ValueError("Question must not be empty.")

with tempfile.TemporaryDirectory() as tmp:
    schemas, paths = materialize_mini_bird_databases(pathlib.Path(tmp))
    if db_id not in schemas:
        raise ValueError(f"Unknown Mini-BIRD database: {db_id}")

    schema = schemas[db_id]
    db_path = paths[db_id]
    task = NLQueryTask(
        question_id="playground_query",
        db_id=db_id,
        question=question,
        evidence=evidence,
        difficulty=QueryDifficulty.MODERATE,
        gold_sql="",
        is_voice_perturbed=simulate_voice,
    )
    if simulate_voice:
        task = perturb_task_for_voice(task)

    intent = canonicalize_intent(task.question, task.evidence)
    retriever = CellValueRetriever.from_schema_and_sqlite(schema, db_path)
    value_matches = retriever.retrieve(intent) if enable_value_grounding else ()
    linked = link_schema_with_fk_closure(
        schema=schema,
        intent=intent,
        evidence=task.evidence,
        value_matches=value_matches,
        config=SchemaLinkerConfig(
            enable_fk_closure=enable_fk_closure,
            enable_value_grounding=enable_value_grounding,
        ),
    )

    sandbox = SQLiteReadOnlySandbox(SandboxPolicy(allowed_db_root=pathlib.Path(tmp)))
    llm = SchemaGuidedDiagnosticSynthesizer()

    argus = ArgusSQLPipeline(
        llm=llm,
        sandbox=sandbox,
        config=ArgusAblationConfig(
            system_name="Argus-SQL",
            enable_voice_canonicalizer=enable_voice_canonicalizer,
            enable_value_grounding=enable_value_grounding,
            enable_fk_closure=enable_fk_closure,
            enable_semantic_verifier=enable_semantic_verifier,
        ),
    )
    pred = argus.predict(task, schema, db_path, value_retriever=retriever)
    final_outcome = sandbox.execute(db_path, pred.final_sql)

    b0 = RawDDLPipeline(llm=llm, sandbox=sandbox)
    b0_pred = b0.predict(task, schema, db_path, value_retriever=retriever)
    b0_outcome = sandbox.execute(db_path, b0_pred.final_sql)

    def serialize_outcome(out):
        return {
            "succeeded": out.succeeded,
            "column_names": list(out.column_names),
            "rows": [list(r) for r in out.rows[:25]],
            "row_count": out.row_count,
            "execution_time_ms": round(out.execution_time_ms, 3),
            "error_message": out.error_message,
        }

    result = {
        "input_question": task.question,
        "evidence": task.evidence,
        "stage1_intent": {
            "canonical_question": intent.canonical_question,
            "disfluencies_removed": intent.disfluencies_removed,
            "entities": list(intent.entities),
            "requires_floating_division": intent.requires_floating_division,
            "requires_extrema_order": intent.requires_extrema_order,
            "expected_projection_arity": intent.expected_projection_arity,
            "complexity": intent.complexity.value,
        },
        "stage2_linking": {
            "selected_tables": list(linked.selected_tables),
            "bridge_tables_added": list(linked.bridge_tables_added),
            "value_matches": [
                {
                    "table": m.table_name,
                    "column": m.column_name,
                    "matched_value": m.matched_value,
                    "query_span": m.query_span,
                    "similarity": round(m.similarity_score, 3),
                }
                for m in value_matches
            ],
            "ddl_prompt": linked.ddl_prompt,
        },
        "argus_prediction": {
            "final_sql": pred.final_sql,
            "latency_ms": round(pred.latency_ms, 3),
            "total_tokens": pred.total_tokens,
            "metadata": dict(pred.metadata),
            "outcome": serialize_outcome(final_outcome),
            "candidates": [
                {
                    "strategy": vc.candidate.strategy,
                    "sql": vc.candidate.sql,
                    "was_repaired": vc.was_repaired,
                    "consensus_weight": round(vc.consensus_weight, 3),
                    "succeeded": vc.outcome.succeeded,
                    "row_count": vc.outcome.row_count,
                    "error_message": vc.outcome.error_message,
                    "issues": [
                        {
                            "code": iss.code,
                            "severity": iss.severity,
                            "message": iss.message,
                            "repair_hint": iss.repair_hint,
                        }
                        for iss in vc.issues
                    ],
                }
                for vc in pred.verified_candidates
            ],
        },
        "baseline_b0": {
            "final_sql": b0_pred.final_sql,
            "latency_ms": round(b0_pred.latency_ms, 3),
            "total_tokens": b0_pred.total_tokens,
            "outcome": serialize_outcome(b0_outcome),
        },
    }
    print(json.dumps(result))
`;

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', pythonBridge: true });
  });

  app.get('/api/overview', async (_req: Request, res: Response) => {
    try {
      const [cached, diagnostic] = await Promise.all([
        loadFeedbackBundle(),
        loadDiagnosticBenchmark(),
      ]);

      const { bundle, recordsBySuiteAndSystem } = cached;
      const cleanMap = recordsBySuiteAndSystem.get('BIRD-Dev Clean');
      const argusClean = cleanMap?.get('Argus-SQL') || [];

      // Per-database EX breakdown for Argus-SQL Clean
      const dbStatsMap = new Map<string, { total: number; correct: number }>();
      const clusterMap = new Map<
        string,
        {
          category: string;
          subSignature: string;
          count: number;
          dbs: Set<string>;
          sampleQids: string[];
          recommendedFix: string;
        }
      >();

      for (const rec of argusClean) {
        const entry = dbStatsMap.get(rec.db_id) || { total: 0, correct: 0 };
        entry.total += 1;
        if (rec.ex_correct) {
          entry.correct += 1;
        } else {
          const { subSignature, recommendedFix } = classifySubSignature(rec);
          const key = `${rec.failure_category}::${subSignature}`;
          const cluster = clusterMap.get(key) || {
            category: rec.failure_category,
            subSignature,
            count: 0,
            dbs: new Set<string>(),
            sampleQids: [],
            recommendedFix,
          };
          cluster.count += 1;
          cluster.dbs.add(rec.db_id);
          if (cluster.sampleQids.length < 6) {
            cluster.sampleQids.push(rec.question_id);
          }
          clusterMap.set(key, cluster);
        }
        dbStatsMap.set(rec.db_id, entry);
      }

      // Compute Oracle@Systems on BIRD-Dev Clean
      let oracleCorrect = 0;
      let recoverableGaps = 0;
      const allSystems = cleanMap ? Array.from(cleanMap.keys()) : [];
      const byQid = new Map<string, Map<string, boolean>>();
      if (cleanMap) {
        for (const [sys, recs] of cleanMap.entries()) {
          for (const rec of recs) {
            let sysMap = byQid.get(rec.question_id);
            if (!sysMap) {
              sysMap = new Map<string, boolean>();
              byQid.set(rec.question_id, sysMap);
            }
            sysMap.set(sys, rec.ex_correct);
          }
        }
        for (const sysMap of byQid.values()) {
          const anyCorrect = Array.from(sysMap.values()).some(Boolean);
          if (anyCorrect) oracleCorrect += 1;
          if (!sysMap.get('Argus-SQL') && anyCorrect) {
            recoverableGaps += 1;
          }
        }
      }

      const perDatabase = Array.from(dbStatsMap.entries())
        .map(([db_id, stats]) => ({
          db_id,
          tasks: stats.total,
          correct: stats.correct,
          failed: stats.total - stats.correct,
          ex_pct: stats.total > 0 ? Number(((stats.correct / stats.total) * 100).toFixed(1)) : 0,
        }))
        .sort((a, b) => a.ex_pct - b.ex_pct || a.db_id.localeCompare(b.db_id));

      const failureClusters = Array.from(clusterMap.values())
        .map((c) => ({
          category: c.category,
          subSignature: c.subSignature,
          count: c.count,
          dbs: Array.from(c.dbs).sort(),
          sampleQids: c.sampleQids,
          recommendedFix: c.recommendedFix,
        }))
        .sort((a, b) => b.count - a.count);

      res.json({
        provenance: {
          schema_version: bundle.schema_version,
          created_utc: bundle.created_utc,
          provider: bundle.provider,
          model_label: bundle.model_label,
          split_name: bundle.split_name,
          git_commit: bundle.git_commit,
          payload_sha256: bundle.payload_sha256 || '',
        },
        liveSuites: (bundle.suites || []).map((s) => ({
          suite_name: s.suite_name,
          summaries: s.summaries || [],
        })),
        perDatabase,
        failureClusters,
        oracleSummary: {
          totalTasks: argusClean.length,
          argusCorrect: argusClean.filter((r) => r.ex_correct).length,
          oracleCorrect,
          oraclePct:
            argusClean.length > 0
              ? Number(((oracleCorrect / argusClean.length) * 100).toFixed(1))
              : 0,
          recoverableGaps,
          systemsCount: allSystems.length,
        },
        diagnosticSuites: diagnostic.suites,
      });
    } catch (err) {
      res.status(500).json({ error: `Failed to load benchmark overview: ${String(err)}` });
    }
  });

  app.get('/api/failures', async (req: Request, res: Response) => {
    try {
      const { recordsBySuiteAndSystem } = await loadFeedbackBundle();
      const cleanMap = recordsBySuiteAndSystem.get('BIRD-Dev Clean');
      if (!cleanMap) {
        res.json({ items: [], total: 0, databases: [], categories: [] });
        return;
      }

      const argusRecords = cleanMap.get('Argus-SQL') || [];
      const otherSystems = Array.from(cleanMap.keys()).filter((s) => s !== 'Argus-SQL');

      // Index other systems by question_id for O(1) baseline comparison
      const otherIndex = new Map<string, Map<string, RawTaskRecord>>();
      for (const sys of otherSystems) {
        const idx = new Map<string, RawTaskRecord>();
        for (const r of cleanMap.get(sys) || []) {
          idx.set(r.question_id, r);
        }
        otherIndex.set(sys, idx);
      }

      const dbFilter = typeof req.query.db_id === 'string' ? req.query.db_id.trim() : '';
      const diffFilter = typeof req.query.difficulty === 'string' ? req.query.difficulty.trim() : '';
      const catFilter = typeof req.query.category === 'string' ? req.query.category.trim() : '';
      const recoverableOnly = req.query.recoverable === 'true';
      const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

      const databases = Array.from(new Set(argusRecords.map((r) => r.db_id))).sort();
      const categories = Array.from(
        new Set(argusRecords.filter((r) => !r.ex_correct).map((r) => r.failure_category))
      ).sort();

      const enriched = argusRecords
        .filter((rec) => !rec.ex_correct)
        .map((rec) => {
          const { subSignature, recommendedFix } = classifySubSignature(rec);
          const baselines = otherSystems.map((sys) => {
            const match = otherIndex.get(sys)?.get(rec.question_id);
            return {
              system_name: sys,
              ex_correct: Boolean(match?.ex_correct),
              failure_category: match?.failure_category || 'N/A',
              predicted_sql: match?.predicted_sql || '',
              latency_ms: match?.latency_ms || 0,
            };
          });
          const baselineSolvedBy = baselines.filter((b) => b.ex_correct).map((b) => b.system_name);
          return {
            ...rec,
            sub_signature: subSignature,
            recommended_fix: recommendedFix,
            baseline_solved_by: baselineSolvedBy,
            baselines,
          };
        })
        .filter((item) => {
          if (dbFilter && item.db_id !== dbFilter) return false;
          if (diffFilter && item.difficulty !== diffFilter) return false;
          if (catFilter && item.failure_category !== catFilter) return false;
          if (recoverableOnly && item.baseline_solved_by.length === 0) return false;
          if (search) {
            const hay = [
              item.question_id,
              item.db_id,
              item.predicted_sql || '',
              item.sub_signature,
              item.error_summary || '',
              ...(item.invariant_codes || []),
            ]
              .join(' ')
              .toLowerCase();
            if (!hay.includes(search)) return false;
          }
          return true;
        });

      res.json({
        items: enriched,
        total: enriched.length,
        databases,
        categories,
      });
    } catch (err) {
      res.status(500).json({ error: `Failed to query failure traces: ${String(err)}` });
    }
  });

  app.get('/api/playground/presets', async (_req: Request, res: Response) => {
    try {
      const data = await runPythonJson(PYTHON_PRESETS_SCRIPT, {});
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: `Failed to load Mini-BIRD presets: ${String(err)}` });
    }
  });

  app.post('/api/playground/run', async (req: Request, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      const question = typeof body.question === 'string' ? body.question.trim() : '';
      if (!question || question.length > 1000) {
        res.status(400).json({ error: 'Provide a natural-language question (1-1000 chars).' });
        return;
      }
      const allowedDbs = new Set(['schools_mini', 'finance_mini', 'clinical_mini']);
      const dbId = typeof body.db_id === 'string' && allowedDbs.has(body.db_id)
        ? body.db_id
        : 'schools_mini';

      const data = await runPythonJson(PYTHON_RUN_PIPELINE_SCRIPT, {
        db_id: dbId,
        question,
        evidence: typeof body.evidence === 'string' ? body.evidence.slice(0, 500) : '',
        simulate_voice: Boolean(body.simulate_voice),
        enable_voice_canonicalizer: body.enable_voice_canonicalizer !== false,
        enable_value_grounding: body.enable_value_grounding !== false,
        enable_fk_closure: body.enable_fk_closure !== false,
        enable_semantic_verifier: body.enable_semantic_verifier !== false,
      });
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: `Pipeline execution failed: ${String(err)}` });
    }
  });

  app.post('/api/tools/run', async (req: Request, res: Response) => {
    const action = typeof req.body?.action === 'string' ? req.body.action : '';
    const commandMap: Record<string, { label: string; args: string[] }> = {
      guardrails: {
        label: 'Clean-Room & AST Guardrail Audit',
        args: ['-m', 'argus_sql.guardrails.cli', '--verify-all'],
      },
      tests: {
        label: 'Hermetic Unit Test Suite',
        args: ['-m', 'unittest', 'discover', '-s', 'src', '-p', '*_test.py', '-v'],
      },
      diagnostic: {
        label: 'Mini-BIRD & Ablation Diagnostic Runner',
        args: ['-m', 'argus_sql.evaluation.cli', '--mode', 'diagnostic'],
      },
    };

    const spec = commandMap[action];
    if (!spec) {
      res.status(400).json({ error: 'Invalid tool action. Expected guardrails, tests, or diagnostic.' });
      return;
    }

    const started = Date.now();
    try {
      const { stdout, stderr } = await execFileAsync('python3', spec.args, {
        cwd: REPO_ROOT,
        env: { ...process.env, PYTHONPATH: path.join(REPO_ROOT, 'src') },
        timeout: 60000,
        maxBuffer: 4 * 1024 * 1024,
      });
      res.json({
        action,
        label: spec.label,
        exitCode: 0,
        passed: true,
        durationMs: Date.now() - started,
        stdout,
        stderr,
      });
    } catch (err: unknown) {
      const execErr = err as { code?: number; stdout?: string; stderr?: string; message?: string };
      res.json({
        action,
        label: spec.label,
        exitCode: typeof execErr.code === 'number' ? execErr.code : 1,
        passed: false,
        durationMs: Date.now() - started,
        stdout: execErr.stdout || '',
        stderr: execErr.stderr || execErr.message || String(err),
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(REPO_ROOT, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`Argus-SQL Research Workbench listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Argus-SQL Research Workbench:', err);
  process.exit(1);
});
