/**
 * src/backend/types.ts — BACKEND CONTRACT (single source of truth).
 *
 * Every backend module (src/backend/*) and every account UI component
 * (src/components/account/*) codes against the types and function signatures
 * declared here. SQL migrations (supabase/migrations/*) must produce exactly
 * the RPC names / payloads / result shapes declared in this file.
 *
 * Scoring rules mirrored from src/game/rules.ts — the DATABASE is the
 * authoritative scorer; these TS types only describe the wire format.
 */

// ---------------------------------------------------------------------------
// Supabase auth user (subset we use)
// ---------------------------------------------------------------------------
export interface AuthUser {
  id: string;
  email?: string;
}

// ---------------------------------------------------------------------------
// profiles table
// ---------------------------------------------------------------------------
export type UserRole = 'user' | 'admin';

export interface Profile {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  role: UserRole;
  /** When true, other players may view this player's answers on public pages. */
  share_answers: boolean;
  created_at: string;
  updated_at: string;
}

/** Columns a player may update on their own profile (role is NOT included). */
export interface ProfileUpdate {
  username?: string;
  display_name?: string;
  avatar_url?: string | null;
  share_answers?: boolean;
}

// ---------------------------------------------------------------------------
// Game content (seeded into chapters / questions / answer_options)
// ---------------------------------------------------------------------------
export interface ChapterRow {
  id: string; // 'prologue' | 'chapter1' | 'chapter2' | 'chapter3' | 'epilogue'
  sort_order: number;
  title: string;
  subtitle: string | null;
}

export interface QuestionRow {
  id: string; // 'q_ch1' | 'q_ch2' | 'q_ch3'
  chapter_id: string; // FK -> chapters.id
  prompt: string;
  sort_order: number;
}

export type OptionLabel = 'A' | 'B' | 'C';
export type OptionQuality = 'best' | 'middle' | 'bad' | 'worst';

export interface AnswerOptionRow {
  id: string; // 'q_ch1_A' etc.
  question_id: string;
  label: OptionLabel;
  text: string;
  quality: OptionQuality;
  /** Added to the responsibility-score sum (can be negative). */
  score_delta: number;
  /** Added to the cleanliness penalty (0 when the option has none). */
  cleanliness_penalty: number;
  world_effect: string;
  reflection_note: string;
  sort_order: number;
}

// ---------------------------------------------------------------------------
// game_sessions
// ---------------------------------------------------------------------------
export type SessionStatus = 'in_progress' | 'completed' | 'abandoned';

export interface GameSession {
  id: string;
  user_id: string;
  started_at: string;
  completed_at: string | null;
  status: SessionStatus;
  /** Composite score 0..100 = round((responsibility + cleanliness) / 2). */
  total_score: number | null;
  final_grade: 'S' | 'A' | 'B' | 'C' | 'D' | null;
  responsibility_score: number | null;
  cleanliness_score: number | null;
  completed_spots: number | null;
}

// ---------------------------------------------------------------------------
// user_answers
// ---------------------------------------------------------------------------
export interface UserAnswer {
  id: string;
  session_id: string;
  question_id: string;
  selected_option: string; // FK -> answer_options.id
  /** score_delta copied from the option at submit time (server-computed). */
  score_awarded: number;
  /** 1-based order in which the player answered within the session. */
  answer_order: number;
  answered_at: string;
}

/** Answer joined with its question/option text — used by history & public views. */
export interface UserAnswerWithText {
  question_id: string;
  question_title: string;
  option_label: OptionLabel;
  option_text: string;
  score_delta: number;
  answer_order: number;
  answered_at: string;
}

// ---------------------------------------------------------------------------
// game_results (created only by the trusted completion RPC)
// ---------------------------------------------------------------------------
export interface GameResult {
  id: string;
  session_id: string;
  user_id: string;
  total_score: number;
  responsibility_score: number;
  cleanliness_score: number;
  completed_spots: number;
  final_grade: 'S' | 'A' | 'B' | 'C' | 'D';
  created_at: string;
}

// ---------------------------------------------------------------------------
// user_surveys / user_reflections
// ---------------------------------------------------------------------------
export type SurveyPhase = 'pre' | 'post';
export type SurveyAnswerValue = 'ya_selalu' | 'kadang' | 'belum';

export interface UserSurvey {
  id: string;
  user_id: string;
  session_id: string;
  phase: SurveyPhase;
  answer: SurveyAnswerValue;
  created_at: string;
}

export type ReflectionKey =
  | 'feelingOthersTrash'
  | 'habitToChange'
  | 'whyUserResponsibility';

export interface UserReflection {
  id: string;
  session_id: string;
  user_id: string;
  reflection_question: ReflectionKey;
  reflection_answer: string;
  /** Private by default — only the owner can read unless this is true. */
  is_public: boolean;
  created_at: string;
}

// ---------------------------------------------------------------------------
// achievements
// ---------------------------------------------------------------------------
export type AchievementId =
  | 'eco_hero'
  | 'responsible_student'
  | 'perfect_day'
  | 'good_samaritan';

export interface Achievement {
  id: AchievementId;
  name: string;
  description: string;
  icon: string; // emoji
}

export interface UserAchievement {
  achievement_id: AchievementId;
  earned_at: string;
  session_id: string | null;
}

// ---------------------------------------------------------------------------
// RPC payloads
// ---------------------------------------------------------------------------

/**
 * rpc: start_game_session(p_pre_survey text)
 * Marks any previous in_progress session of the caller as 'abandoned',
 * inserts a new in_progress session, and (when p_pre_survey is not null)
 * stores the pre-game survey for the new session.
 * Returns { session_id: string }.
 */
export interface StartSessionResult {
  session_id: string;
}

/**
 * rpc: submit_answer(p_session_id uuid, p_question_id text, p_option_label text)
 * Validates ownership, in_progress status, question/option pairing and
 * first-answer-per-question; computes score_awarded from answer_options.
 * Returns { answer_id: string; score_delta: number; cleanliness_penalty: number;
 *           answer_order: number }.
 * Raises exception with SQLSTATE/message marker 'already_answered' on duplicates.
 */
export interface SubmitAnswerResult {
  answer_id: string;
  score_delta: number;
  cleanliness_penalty: number;
  answer_order: number;
}

/**
 * Payload for the trusted completion RPC.
 * All counts are validated server-side against the canonical game totals
 * (trash 26, wipes 3, tidies 8, returns 4, spots 6, action points 388);
 * choice deltas and cleanliness penalties are NOT taken from the client —
 * the database derives them from answer_options of the recorded answers.
 */
export interface CompletionStats {
  action_points: number; // 0..388
  disposed_trash: number; // 0..26
  completed_wipes: number; // 0..3
  completed_tidies: number; // 0..8
  completed_returns: number; // 0..4
  completed_spots: number; // 0..6
}

/**
 * rpc: complete_game_session(p_session_id uuid, p_stats jsonb)
 * The ONLY way game_results rows are created. Recomputes responsibility,
 * cleanliness, composite total and grade from p_stats + recorded answers.
 * Idempotent: a second call for an already-completed session returns the
 * existing result (achievements list recomputed, no duplicate rows).
 * Returns CompletionResult.
 */
export interface CompletionResult {
  session_id: string;
  total_score: number;
  responsibility_score: number;
  cleanliness_score: number;
  completed_spots: number;
  final_grade: 'S' | 'A' | 'B' | 'C' | 'D';
  achievements: AchievementId[]; // newly earned in this call
}

/** rpc: abandon_game_session(p_session_id uuid) -> boolean (true if changed). */

/**
 * rpc: get_leaderboard(p_period text)  period: 'all' | 'week' | 'day'
 * Only completed sessions. One row per player:
 *   best_score    = max(total_score) among that player's sessions completed
 *                   inside the window (all-time for 'all').
 *   final_grade   = grade of the session that produced best_score
 *                   (ties -> the earliest such session).
 *   completed_games = that player's all-time completed-session count.
 * Tie-breaking: best_score DESC, then the earliest achievement of that
 * best score ASC, then username ASC. Ranks are dense row numbers 1..n.
 * Callable by anon + authenticated.
 */
export interface LeaderboardRow {
  rank: number;
  user_id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  best_score: number;
  final_grade: 'S' | 'A' | 'B' | 'C' | 'D';
  completed_games: number;
  achieved_at: string;
}

/**
 * rpc: get_player_stats(p_user_id uuid)
 * Public statistics derived from game_results. When the caller is the owner,
 * survey_comparison is included (averages mapped ya_selalu=2, kadang=1, belum=0
 * over pre/post surveys); otherwise survey_comparison is null.
 */
export interface PlayerStats {
  user_id: string;
  total_games: number; // sessions with any progress (all statuses)
  completed_games: number;
  abandoned_games: number;
  in_progress_games: number;
  highest_score: number | null;
  average_score: number | null; // completed sessions only, rounded
  best_grade: 'S' | 'A' | 'B' | 'C' | 'D' | null;
  best_responsibility: number | null;
  best_cleanliness: number | null;
  total_completed_spots: number; // sum over completed sessions (max 6 each)
  survey_comparison: {
    pre_average: number | null; // 0..2
    post_average: number | null; // 0..2
    delta: number | null; // post - pre
    pre_count: number;
    post_count: number;
  } | null;
}

/**
 * rpc: get_public_session_answers(p_session_id uuid)
 * Returns answers for a COMPLETED session. Owner always sees their own;
 * other players only when the owner's profiles.share_answers is true;
 * otherwise an empty set. Never returns emails or private data.
 */

/**
 * rpc: get_public_reflections(p_session_id uuid)
 * Returns only reflections with is_public = true, unless the caller is the
 * owner (who sees all of their own). Empty set otherwise.
 */

/**
 * rpc: get_admin_analytics() -> jsonb
 * Raises (exception marker 'not_admin') unless is_admin().
 * Shape:
 * {
 *   total_players: number,
 *   total_sessions: number,
 *   completed_sessions: number,
 *   abandoned_sessions: number,
 *   in_progress_sessions: number,
 *   average_score: number | null,        // completed only
 *   average_responsibility: number | null,
 *   average_cleanliness: number | null,
 *   top_answers: Array<{
 *     question_id: string, option_label: string, option_text: string,
 *     pick_count: number, pick_percent: number
 *   }>                                    // most frequently selected, all sessions
 * }
 */
export interface AdminAnalytics {
  total_players: number;
  total_sessions: number;
  completed_sessions: number;
  abandoned_sessions: number;
  in_progress_sessions: number;
  average_score: number | null;
  average_responsibility: number | null;
  average_cleanliness: number | null;
  top_answers: Array<{
    question_id: string;
    option_label: string;
    option_text: string;
    pick_count: number;
    pick_percent: number;
  }>;
}

// ---------------------------------------------------------------------------
// Admin survey dashboard
// ---------------------------------------------------------------------------
// Shapes returned by the admin-only RPCs in
// supabase/migrations/20261218090000_admin_survey_analytics.sql:
//
//   get_admin_survey_analytics(p_from, p_to)      -> AdminSurveyAnalytics
//   get_admin_reflection_entries(...)             -> AdminReflectionPage
//
// Both raise 'not_admin' for anyone whose profile.role is not 'admin'.

/** One answer option with its share of the answers for that phase. */
export interface SurveyDistributionRow {
  answer: SurveyAnswerValue;
  count: number;
  /** Percentage of the answers for this phase, 0..100, one decimal. */
  percent: number;
}

/** Observed pre -> post movement across sessions that answered both phases. */
export interface SurveyTransitionRow {
  pre_answer: SurveyAnswerValue;
  post_answer: SurveyAnswerValue;
  count: number;
}

export interface AdminSurveySummary {
  /** Distinct players who submitted at least one survey answer. */
  total_respondents: number;
  total_answers: number;
  pre_count: number;
  post_count: number;
  /** Sessions that answered both the pre and the post survey. */
  completed_surveys: number;
}

/**
 * Averages on a 0..2 scale (ya_selalu = 2, kadang = 1, belum = 0) over the
 * sessions that answered both phases. Null when nothing is paired yet.
 */
export interface AdminSurveyAwareness {
  pre_average: number | null;
  post_average: number | null;
  delta: number | null;
  paired_count: number;
}

export interface AdminSurveyReflections {
  total: number;
  public_count: number;
  sessions: number;
  by_question: Array<{ question: ReflectionKey; count: number }>;
}

/** Survey answers joined to the finished game of the same session. */
export interface AdminSurveyGameplayComparison {
  respondents: { count: number; average_total_score: number | null };
  non_respondents: { count: number; average_total_score: number | null };
  by_pre_answer: Array<{
    answer: SurveyAnswerValue;
    players: number;
    average_total_score: number | null;
    average_responsibility: number | null;
    average_cleanliness: number | null;
  }>;
}

export interface AdminSurveyDailyPoint {
  /** Local (Asia/Jakarta) date, YYYY-MM-DD. */
  date: string;
  pre: number;
  post: number;
}

export interface AdminSurveyAnalytics {
  range: { from: string; to: string };
  summary: AdminSurveySummary;
  pre_distribution: SurveyDistributionRow[];
  post_distribution: SurveyDistributionRow[];
  awareness: AdminSurveyAwareness;
  transitions: SurveyTransitionRow[];
  reflections: AdminSurveyReflections;
  survey_vs_gameplay: AdminSurveyGameplayComparison;
  /** Up to the last 30 days inside the selected range, oldest first. */
  daily_trend: AdminSurveyDailyPoint[];
}

/** One free-text reflection as returned to an administrator. */
export interface AdminReflectionEntry {
  id: string;
  session_id: string;
  username: string;
  display_name: string | null;
  reflection_question: ReflectionKey;
  reflection_answer: string;
  is_public: boolean;
  created_at: string;
}

export interface AdminReflectionPage {
  total: number;
  limit: number;
  offset: number;
  entries: AdminReflectionEntry[];
}

/** Optional inclusive created_at bounds shared by the admin survey RPCs. */
export interface SurveyDateRange {
  from?: string | null;
  to?: string | null;
}

// ---------------------------------------------------------------------------
// Canonical game constants — MUST equal src/game/rules.ts & worldData.ts
// ---------------------------------------------------------------------------
export const CANONICAL = {
  MAX_ACTION_POINTS: 388,
  TOTAL_TRASH: 26,
  TOTAL_WIPES: 3,
  TOTAL_TIDIES: 8,
  TOTAL_RETURNS: 4,
  TOTAL_SPOTS: 6,
} as const;

/** chapterIndex (0..2) -> question id used by submit_answer. */
export const CHAPTER_QUESTION_IDS = ['q_ch1', 'q_ch2', 'q_ch3'] as const;

// ---------------------------------------------------------------------------
// UI-facing shared shapes (part of the contract)
// ---------------------------------------------------------------------------

/** Result of any auth call — error strings are user-facing Indonesian. */
export interface AuthCallResult {
  error: string | null;
  needsConfirmation?: boolean;
}

/** One row of the personal game history list. */
export interface HistoryEntry {
  session: GameSession;
  result: GameResult | null;
}

/** Publicly visible summary of one completed session (public player page). */
export interface PublicSessionSummary {
  session_id: string;
  total_score: number;
  final_grade: 'S' | 'A' | 'B' | 'C' | 'D';
  responsibility_score: number;
  cleanliness_score: number;
  completed_spots: number;
  completed_at: string;
}

/** Which overlay view the account panel is showing. */
export type AccountView =
  | 'auth'
  | 'profile'
  | 'history'
  | 'leaderboard'
  | 'admin';

/** Save lifecycle of the current game session (shown on the end screen). */
export type GameSaveState =
  | 'disabled' // backend not configured
  | 'guest' // not signed in — result stashed locally / not saved
  | 'saving'
  | 'saved'
  | 'error';
