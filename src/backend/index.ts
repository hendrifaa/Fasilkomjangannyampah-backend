// Public entry point of the backend integration layer.
export { AuthProvider, useAuth } from './auth';
export type { AuthContextValue } from './auth';

export { isBackendEnabled, getSupabase } from './client';

export {
  gameSync,
  getGameSyncState,
  subscribeGameSync,
  useGameSyncState,
  bindAuth,
} from './gameSync';
export type { GameSyncState, GameSyncStatus } from './gameSync';

export { startSession, abandonSession, saveSurvey, saveReflections } from './sessions';
export { submitChoiceAnswer } from './answers';
export { previewScores, clampScore } from './scoring';
export { completeSession } from './results';
export {
  listMySessions,
  getSessionDetail,
  listPublicResults,
  getPublicProfile,
  getPublicAnswers,
  getPublicReflections,
} from './history';
export { getLeaderboard } from './leaderboard';
export type { LeaderboardPeriod } from './leaderboard';
export { getPlayerStats } from './stats';
export { listAchievements, listUserAchievements } from './achievements';
export { getAdminAnalytics } from './analytics';
export { getAdminSurveyAnalytics, getAdminReflectionEntries } from './surveys';

export type {
  AccountView,
  Achievement,
  AchievementId,
  AdminAnalytics,
  AdminReflectionEntry,
  AdminReflectionPage,
  AdminSurveyAnalytics,
  AdminSurveyAwareness,
  AdminSurveyDailyPoint,
  AdminSurveyGameplayComparison,
  AdminSurveyReflections,
  AdminSurveySummary,
  AuthCallResult,
  AuthUser,
  CompletionResult,
  CompletionStats,
  GameResult,
  GameSaveState,
  GameSession,
  HistoryEntry,
  LeaderboardRow,
  OptionLabel,
  OptionQuality,
  PlayerStats,
  Profile,
  ProfileUpdate,
  PublicSessionSummary,
  ReflectionKey,
  SessionStatus,
  StartSessionResult,
  SubmitAnswerResult,
  SurveyAnswerValue,
  SurveyDateRange,
  SurveyDistributionRow,
  SurveyPhase,
  SurveyTransitionRow,
  UserAchievement,
  UserAnswer,
  UserAnswerWithText,
  UserReflection,
  UserRole,
  UserSurvey,
} from './types';
