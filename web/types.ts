export type WorkspaceTab = 'benchmarks' | 'failures' | 'playground' | 'guardrails';

export interface SystemSummary {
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

export interface BenchmarkSuite {
  suite_name: string;
  summaries: SystemSummary[];
}

export interface DatabaseStat {
  db_id: string;
  tasks: number;
  correct: number;
  failed: number;
  ex_pct: number;
}

export interface FailureClusterSummary {
  category: string;
  subSignature: string;
  count: number;
  dbs: string[];
  sampleQids: string[];
  recommendedFix: string;
}

export interface OverviewResponse {
  provenance: {
    schema_version: string;
    created_utc: string;
    provider: string;
    model_label: string;
    split_name: string;
    git_commit: string;
    payload_sha256: string;
  };
  liveSuites: BenchmarkSuite[];
  perDatabase: DatabaseStat[];
  failureClusters: FailureClusterSummary[];
  oracleSummary: {
    totalTasks: number;
    argusCorrect: number;
    oracleCorrect: number;
    oraclePct: number;
    recoverableGaps: number;
    systemsCount: number;
  };
  diagnosticSuites: BenchmarkSuite[];
}

export interface BaselineOutcome {
  system_name: string;
  ex_correct: boolean;
  failure_category: string;
  predicted_sql: string;
  latency_ms: number;
}

export interface FailureRecord {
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
  sub_signature: string;
  recommended_fix: string;
  baseline_solved_by: string[];
  baselines: BaselineOutcome[];
}

export interface FailuresResponse {
  items: FailureRecord[];
  total: number;
  databases: string[];
  categories: string[];
}

export interface MiniSchema {
  db_id: string;
  tables: {
    name: string;
    columns: { name: string; dtype: string; is_primary_key: boolean }[];
  }[];
  foreign_keys: {
    from_table: string;
    from_column: string;
    to_table: string;
    to_column: string;
  }[];
}

export interface MiniTaskPreset {
  question_id: string;
  db_id: string;
  difficulty: string;
  question: string;
  voice_question: string;
  evidence: string;
  gold_sql: string;
}

export interface PlaygroundPresetsResponse {
  schemas: MiniSchema[];
  tasks: MiniTaskPreset[];
}

export interface ExecutionOutcomePayload {
  succeeded: boolean;
  column_names: string[];
  rows: unknown[][];
  row_count: number;
  execution_time_ms: number;
  error_message: string;
}

export interface PlaygroundRunResponse {
  input_question: string;
  evidence: string;
  stage1_intent: {
    canonical_question: string;
    disfluencies_removed: number;
    entities: string[];
    requires_floating_division: boolean;
    requires_extrema_order: boolean;
    expected_projection_arity: number;
    complexity: string;
  };
  stage2_linking: {
    selected_tables: string[];
    bridge_tables_added: string[];
    value_matches: {
      table: string;
      column: string;
      matched_value: string;
      query_span: string;
      similarity: number;
    }[];
    ddl_prompt: string;
  };
  argus_prediction: {
    final_sql: string;
    latency_ms: number;
    total_tokens: number;
    metadata: Record<string, string>;
    outcome: ExecutionOutcomePayload;
    candidates: {
      strategy: string;
      sql: string;
      was_repaired: boolean;
      consensus_weight: number;
      succeeded: boolean;
      row_count: number;
      error_message: string;
      issues: {
        code: string;
        severity: string;
        message: string;
        repair_hint: string;
      }[];
    }[];
  };
  baseline_b0: {
    final_sql: string;
    latency_ms: number;
    total_tokens: number;
    outcome: ExecutionOutcomePayload;
  };
}

export interface ToolRunResponse {
  action: string;
  label: string;
  exitCode: number;
  passed: boolean;
  durationMs: number;
  stdout: string;
  stderr: string;
}
