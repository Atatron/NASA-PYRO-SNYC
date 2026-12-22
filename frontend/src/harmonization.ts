// Contracts of the comparison of two satellites, fire by fire and day by day, and its settings.
import { create } from 'zustand'

export interface Err { mae: number; rmse: number; mbe: number; n: number }
export interface Harmonization {
  dataset_revision: number
  method_version: string
  config: Record<string, unknown>
  stage1: { unit: string; grid_deg: number; grid_rule: string; measurement: string; filters_applied: string; sensor_note: string }
  stage2: {
    modis_platforms: string[]; viirs_series: string; tolerance_min: number; event_gap_min: number; evidence_radius_deg: number
    events: { modis: number; viirs: number }; candidate_pairs: number; class_counts: Record<string, number>; class_doc: Record<string, string>
    dt_minutes: { histogram: { from_min: number; to_min: number; n: number }[]; median: number | null; max: number | null }
    matching_rule: string; coverage_verification: { status: string; note: string }; platforms_missing: string[]; warning?: string
  }
  stage3: {
    equation: string; prediction: string; estimator: string; unit_set: string; n_units: number; status: 'ok' | 'insufficient'; reason: string | null
    split?: { test_starts: string; rule: string; train_period: [string, string] | null; test_period: [string, string] | null; n_train: number; n_test: number }
    fit?: { alpha: number; beta: number; se_alpha: number; se_beta: number; ci95_alpha: [number, number]; ci95_beta: [number, number]; r2_log: number | null; residual_sd_log: number; n: number; duan_smearing_factor: number }
    evaluation?: {
      held_out: { unadjusted: Err; calibrated: Err; training_mean_reference: Err; improvement_vs_unadjusted: { mae_pct: number | null; rmse_pct: number | null; abs_mbe_pct: number | null; definition: string } }
      definitions: Record<string, string>; retransformation_note: string
      observed_means: { train_M: number; train_V: number; test_M: number; test_V: number }
    }
    bins?: { V_range: string; n: number; mean_V: number; mean_M: number; mean_M_hat: number }[]
    daily_test?: { date: string; M: number; V: number; M_hat: number; units: number }[]
    scatter?: { V: number; M: number; set: string; class: string; date: string }[]
    curve?: { V: number; M_hat: number }[]
  }
  interpretation: string[]
}

export interface Check { id: string; label: string; passed: boolean; value: string; rule: string }
export interface Validity { status: 'passes' | 'not_validated'; label: string; rules_version?: string; checks: Check[]; scope: string; applies_to?: string; note?: string }
export type HarmonizationRun = Harmonization & {
  validity: Validity
  stage3: Harmonization['stage3'] & { evaluation?: { held_out: { training_median_reference?: Err } } }
}

export interface ModelSummary {
  method_version: string; apply_version: string; config: Record<string, unknown>; validity: Validity; calibrated_available: boolean
  fit_status: string; unit_set: string; domain_doc: string; estimate_doc: string; grid_deg: number; dataset_revision: number
  alpha?: number; beta?: number; test_starts?: string; train_period?: [string, string]; test_period?: [string, string]; train_v_max?: number | null
  calibrated_unavailable_reason?: string
}
export type Validation = 'validated' | 'too_few' | 'no_held_out'
export interface MapCell {
  ci: number; cj: number; modis: number; viirs: number; modis_events: number; viirs_events: number; pairs: number; viirs_events_in_domain: number
  cal: number | null; cal_domain: number | null; value_cal: number | null; extrapolated_events: number; dt_median: number | null
  validation: Validation; region_mae: number | null; region_n_test: number
  value_ratio?: number | null // 1.4: day-level ratio index (c × VIIRS), only when the aggregate gate passes
}
export interface Pair { ci: number; cj: number; modis_platform: string; t_modis: string; t_viirs: string; dt_min: number; M: number; V: number; M_hat: number | null; set: 'train' | 'test' | null }
export interface HMap {
  window: { date: string; mode_days: number; start: string; end: string; utc_interval: [string, string]; period_role: 'held_out' | 'training' | 'mixed' | null; period_role_doc: string | null }
  scope: 'all' | 'domain'; error_grid_deg: number; min_n: number; cells: MapCell[]; truncated: boolean; pairs: Pair[]; pairs_truncated: boolean
  totals: { modis: number; viirs: number; modis_events: number; viirs_events: number; pairs: number; cells: number; cal: number | null; cal_domain: number | null; cells_viirs: number; cells_viirs_validated: number }
  model: ModelSummary; event_day_rule: string; modis_label: string; viirs_label: string
  ratio_model?: { available: boolean; c: number | null; gate_status: string | null; split: string | null; label: string }
  suggested_days: { training: { date: string; pairs: number }[]; held_out: { date: string; pairs: number }[] }
}
export interface ErrCell { ci: number; cj: number; n_test: number; n_train: number; mae_cal: number | null; mae_unadj: number | null; rmse_cal: number | null; mbe_cal: number | null; improvement_pct: number | null; status: Validation }
export interface HErrors {
  error_grid_deg: number; comparison_grid_deg: number; min_n: number; metric: string; unit: string; definition: string; error_grids: number[]; min_n_choices: number[]
  model: ModelSummary; cells: ErrCell[]
  summary: null | { cells_validated: number; cells_too_few: number; cells_no_held_out: number; held_out_units: number; held_out_units_in_validated_cells: number
    share_in_validated_cells: number | null; overall_mae_cal: number; overall_mae_unadj: number; validated_cells_mae_cal_range: [number, number] | null; validated_cells_worse_than_unadjusted: number }
}

// ------------------------------------------------------------------ one ratio for whole days (1.4)
export type AggQuantity = 'detections' | 'cells'
export interface AggMetrics { n: number; mae: number | null; rmse: number | null; mbe: number | null; ratio: number | null; sum_pred: number; sum_obs: number; value?: number }
export interface AggYear { year: number; c: number; train_days: number; test_days: number; ratio: number | null; mae: number | null; rmse: number | null; mbe: number | null
  sum_modis: number; sum_estimate: number; raw_ratio: number | null; constant_mae: number | null; within_level: boolean }
export interface AggGate { version: string; status: 'passes' | 'not_validated' | 'insufficient'; checks: Check[]; label: string; note?: string }
export interface AggEval {
  quantity: AggQuantity; definition: string; status: 'ok' | 'insufficient'; reason?: string; c: number | null; split: string | null
  train_days: number; held_out_days: number; train_period: [string, string] | null; held_out_period: [string, string] | null; known_days: number; days: number; unknown_share: number | null
  bootstrap?: { n_boot: number; seed: number; blocks: number; c_lo: number; c_hi: number; rule: string } | null
  held_out?: Record<string, AggMetrics>; training?: Record<string, AggMetrics>; loglog_slope_diagnostic?: { alpha: number; beta: number; note: string }
  activity?: { threshold: number; rule: string; high: Record<string, AggMetrics>; low: Record<string, AggMetrics> }
  monthly?: { months: number; min_known_days: number; raw_viirs: AggMetrics; day_ratio: AggMetrics; share_within_level?: number | null }
  rolling_origin?: { years: AggYear[]; rule: string }
  gate: AggGate
}
export interface AggReport {
  method_version: string; gate_version: string; dataset_revision: number; config: Record<string, unknown>; effective_filters: Record<string, unknown>
  split: string | null; split_rule: string; equation: string; modis_label: string; viirs_label: string; estimate_label: Record<AggQuantity, string>
  valid_period: [string, string] | null; event_model_compared: boolean; quantities: Record<AggQuantity, AggEval>; reference_doc: string
  coverage: { status: string; note: string }; limitations: string[]
}

/** Settings of a comparison of two satellites. `run`: what is on screen, "packed" for the finished one that ships with the page. */
export interface PairState {
  viirs: 'VIIRS_SNPP' | 'VIIRS_N20' | 'VIIRS_N21'
  modis: 'Aqua' | 'Terra' | 'Aqua,Terra'
  tol: number
  grid: number
  metric: 'detections' | 'frp_sum'
  unitSet: 'matched' | 'matched_plus_proxy'
  testFraction: number
  days: 'all' | 'range'
  run: string | null
  set: (p: Partial<PairState>) => void
}
export const PAIR_DEFAULT = { viirs: 'VIIRS_SNPP', modis: 'Aqua', tol: 30, grid: 0.1, metric: 'detections', unitSet: 'matched', testFraction: 0.2, days: 'all' } as const
export const usePairSettings = create<PairState>((set) => ({ ...PAIR_DEFAULT, run: null, set: (p) => set(p) }))
