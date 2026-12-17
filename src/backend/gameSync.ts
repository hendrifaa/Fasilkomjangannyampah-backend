import { useSyncExternalStore } from 'react';
import { isBackendEnabled } from './client';
import { submitChoiceAnswer } from './answers';
import { completeSession } from './results';
import { abandonSession, saveReflections, saveSurvey, startSession } from './sessions';
import type {
  CompletionResult,
  CompletionStats,
  OptionLabel,
  SurveyPhase,
} from './types';
import type { ReflectionAnswers, SurveyAnswer } from '../game/types';

export type GameSyncStatus =
  | 'disabled'
  | 'signed_out'
  | 'starting'
  | 'in_session'
  | 'completing'
  | 'completed'
  | 'error'
  /** A finished guest game is stashed locally, waiting for sign-in. */
  | 'guest';

export interface GameSyncState {
  status: GameSyncStatus;
  sessionId: string | null;
  lastResult: CompletionResult | null;
  lastError: string | null;
  /** True when a finished game is stashed locally, waiting for sign-in. */
  pendingGuestSave: boolean;
}

interface BufferedAnswer {
  chapterIndex: number;
  optionLabel: OptionLabel;
  scoreDelta: number;
}

interface GameBuffer {
  preSurvey: SurveyAnswer;
  answers: BufferedAnswer[];
  stats: CompletionStats | null;
  postSurvey: SurveyAnswer;
  reflections: ReflectionAnswers | null;
}

interface PendingSave {
  preSurvey: SurveyAnswer;
  answers: BufferedAnswer[];
  stats: CompletionStats;
  postSurvey: SurveyAnswer;
  reflections: ReflectionAnswers | null;
  stashedAt: string;
  /** Session the guest game was played against, when one existed. */
  sessionId: string | null;
}

const STORAGE_KEY = 'tyb_pending_save_v1';

function emptyBuffer(): GameBuffer {
  return {
    preSurvey: null,
    answers: [],
    stats: null,
    postSurvey: null,
    reflections: null,
  };
}

function readStash(): PendingSave | null {
  if (!isBackendEnabled || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingSave> | null;
    if (!parsed || typeof parsed !== 'object' || !parsed.stats) return null;
    const answers = Array.isArray(parsed.answers)
      ? parsed.answers.filter(isBufferedAnswer).map((answer) => ({
          chapterIndex: answer.chapterIndex,
          optionLabel: answer.optionLabel,
          scoreDelta: typeof answer.scoreDelta === 'number' ? answer.scoreDelta : 0,
        }))
      : [];
    return {
      preSurvey: normalizeSurvey(parsed.preSurvey),
      answers,
      stats: parsed.stats,
      postSurvey: normalizeSurvey(parsed.postSurvey),
      reflections: parsed.reflections ?? null,
      stashedAt:
        typeof parsed.stashedAt === 'string'
          ? parsed.stashedAt
          : new Date().toISOString(),
      sessionId: typeof parsed.sessionId === 'string' ? parsed.sessionId : null,
    };
  } catch (err) {
    console.warn('[backend] gagal membaca simpanan tamu', err);
    return null;
  }
}

function writeStash(payload: PendingSave): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch (err) {
    console.warn('[backend] gagal menyimpan hasil tamu', err);
  }
}

function removeStash(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch (err) {
    console.warn('[backend] gagal menghapus simpanan tamu', err);
  }
}

function normalizeSurvey(value: unknown): SurveyAnswer {
  return value === 'ya_selalu' || value === 'kadang' || value === 'belum' ? value : null;
}

function isBufferedAnswer(value: unknown): value is BufferedAnswer {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<BufferedAnswer>;
  return (
    typeof item.chapterIndex === 'number' &&
    (item.optionLabel === 'A' || item.optionLabel === 'B' || item.optionLabel === 'C')
  );
}

function upsertByChapter(
  list: BufferedAnswer[],
  answer: BufferedAnswer,
): BufferedAnswer[] {
  return [...list.filter((item) => item.chapterIndex !== answer.chapterIndex), answer];
}

function dedupeAnswers(...lists: BufferedAnswer[][]): BufferedAnswer[] {
  const byChapter = new Map<number, BufferedAnswer>();
  for (const list of lists) {
    for (const answer of list) byChapter.set(answer.chapterIndex, answer);
  }
  return [...byChapter.values()].sort((a, b) => a.chapterIndex - b.chapterIndex);
}

const listeners = new Set<() => void>();

let currentUser: { id: string; email?: string } | null = null;
let buffer: GameBuffer = emptyBuffer();
let retryQueue: BufferedAnswer[] = [];
let startTask: Promise<void> | null = null;
let flushInflight = false;

let state: GameSyncState = {
  status: isBackendEnabled ? 'signed_out' : 'disabled',
  sessionId: null,
  lastResult: null,
  lastError: null,
  pendingGuestSave: readStash() !== null,
};

function notify(): void {
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch (err) {
      console.warn('[backend] gameSync listener', err);
    }
  }
}

function setState(patch: Partial<GameSyncState>): void {
  state = { ...state, ...patch };
  notify();
}

function idleStatus(): GameSyncStatus {
  return currentUser ? 'in_session' : 'signed_out';
}

export function getGameSyncState(): GameSyncState {
  return state;
}

export function subscribeGameSync(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/** React hook: current game-sync state, re-rendering on changes. */
export function useGameSyncState(): GameSyncState {
  return useSyncExternalStore(subscribeGameSync, getGameSyncState, getGameSyncState);
}

async function submitLive(answer: BufferedAnswer): Promise<void> {
  const sessionId = state.sessionId;
  if (!sessionId) return;
  const { error } = await submitChoiceAnswer(
    sessionId,
    answer.chapterIndex,
    answer.optionLabel,
  );
  if (error) {
    console.warn('[backend] submit_answer gagal, dicoba lagi saat selesai', error);
    retryQueue = upsertByChapter(retryQueue, answer);
  }
}

async function flushAnswers(sessionId: string): Promise<void> {
  const pending = dedupeAnswers(buffer.answers, retryQueue);
  retryQueue = [];
  for (const answer of pending) {
    const { error } = await submitChoiceAnswer(
      sessionId,
      answer.chapterIndex,
      answer.optionLabel,
    );
    if (error) retryQueue = upsertByChapter(retryQueue, answer);
  }
}

async function persistExtras(sessionId: string): Promise<void> {
  if (buffer.postSurvey) {
    const { error } = await saveSurvey(sessionId, 'post', buffer.postSurvey);
    if (error) console.warn('[backend] simpan survey', error);
  }
  if (buffer.reflections) {
    const { error } = await saveReflections(sessionId, buffer.reflections);
    if (error) console.warn('[backend] simpan refleksi', error);
  }
}

function startSessionTask(preSurvey: SurveyAnswer): void {
  startTask = (async () => {
    const { sessionId, error } = await startSession(preSurvey);
    if (!sessionId) {
      setState({
        status: 'error',
        lastError: error ?? 'Sesi permainan tidak bisa dimulai.',
      });
      return;
    }
    setState({ sessionId, status: 'in_session', lastError: null });
    // Answers picked while the session was being created still need submitting.
    await flushAnswers(sessionId);
  })();
  void startTask;
}

/**
 * Called by AuthProvider whenever the Supabase auth state changes.
 * Sign-in flushes a stashed guest save; sign-out resets the in-memory
 * session but keeps the local stash and the DB rows.
 */
export function bindAuth(user: { id: string; email?: string } | null): void {
  if (!isBackendEnabled) return;
  const wasSignedIn = currentUser !== null;
  currentUser = user;

  if (user) {
    if (!wasSignedIn) {
      if (!state.sessionId && (state.status === 'signed_out' || state.status === 'guest')) {
        setState({ status: 'in_session' });
      }
      void gameSync.flushPendingGuestSave();
    }
    return;
  }

  buffer = emptyBuffer();
  retryQueue = [];
  startTask = null;
  setState({ status: 'signed_out', sessionId: null });
}

export const gameSync = {
  /** Call when the player starts a new game (App: resetAndStartStory). */
  onGameStart(preSurvey: SurveyAnswer): void {
    if (!isBackendEnabled) return;
    buffer = { ...emptyBuffer(), preSurvey };
    retryQueue = [];
    startTask = null;
    setState({ sessionId: null, lastResult: null, lastError: null });

    if (!currentUser) {
      setState({ status: 'signed_out' });
      return;
    }
    setState({ status: 'starting' });
    startSessionTask(preSurvey);
  },

  /** Call right after a chapter choice is recorded. */
  onChoiceSelected(
    chapterIndex: number,
    optionLabel: OptionLabel,
    scoreDelta: number,
  ): void {
    if (!isBackendEnabled) return;
    const answer: BufferedAnswer = { chapterIndex, optionLabel, scoreDelta };
    buffer = { ...buffer, answers: upsertByChapter(buffer.answers, answer) };
    void submitLive(answer);
  },

  /** Call when the game phase becomes 'ended'. Never throws. */
  async onGameFinished(stats: CompletionStats): Promise<CompletionResult | null> {
    if (!isBackendEnabled) return null;
    buffer = { ...buffer, stats };
    try {
      if (startTask) await startTask;

      if (state.sessionId) {
        const sessionId = state.sessionId;
        setState({ status: 'completing' });
        await flushAnswers(sessionId);
        const { data, error } = await completeSession(sessionId, stats);
        if (!data || error) {
          setState({
            status: 'error',
            lastError: error ?? 'Hasil permainan gagal disimpan.',
          });
          return null;
        }
        setState({ status: 'completed', lastResult: data, lastError: null });
        await persistExtras(sessionId);
        return data;
      }

      if (currentUser) {
        setState({ status: 'starting' });
        const started = await startSession(buffer.preSurvey);
        if (!started.sessionId) {
          setState({
            status: 'error',
            lastError: started.error ?? 'Sesi permainan tidak bisa dimulai.',
          });
          return null;
        }
        const sessionId = started.sessionId;
        setState({ sessionId, status: 'in_session' });
        await flushAnswers(sessionId);
        setState({ status: 'completing' });
        const { data, error } = await completeSession(sessionId, stats);
        if (!data || error) {
          setState({
            status: 'error',
            lastError: error ?? 'Hasil permainan gagal disimpan.',
          });
          return null;
        }
        setState({ status: 'completed', lastResult: data, lastError: null });
        await persistExtras(sessionId);
        return data;
      }

      writeStash({
        preSurvey: buffer.preSurvey,
        answers: buffer.answers,
        stats,
        postSurvey: buffer.postSurvey,
        reflections: buffer.reflections,
        stashedAt: new Date().toISOString(),
        sessionId: state.sessionId,
      });
      setState({ status: 'guest', pendingGuestSave: true });
      return null;
    } catch (err) {
      console.warn('[backend] onGameFinished', err);
      setState({ status: 'error', lastError: 'Hasil permainan gagal disimpan.' });
      return null;
    }
  },

  /** Call when the player returns to title / restarts with a session still open. */
  onReturnToTitle(): void {
    if (!isBackendEnabled) return;
    const sessionId = state.sessionId;
    if (sessionId && state.status !== 'completed') {
      void abandonSession(sessionId);
    }
    buffer = emptyBuffer();
    retryQueue = [];
    startTask = null;
    setState({ sessionId: null, status: idleStatus(), lastError: null });
  },

  /** Persist the current survey answer (null is skipped, never clears). */
  onSurveyChanged(phase: SurveyPhase, answer: SurveyAnswer): void {
    if (!isBackendEnabled || answer === null) return;
    buffer =
      phase === 'pre'
        ? { ...buffer, preSurvey: answer }
        : { ...buffer, postSurvey: answer };
    const sessionId = state.sessionId;
    if (!sessionId) return;
    void saveSurvey(sessionId, phase, answer).then(({ error }) => {
      if (error) console.warn('[backend] simpan survey', error);
    });
  },

  /** Persist the current reflections (empty strings are skipped). */
  onReflectionsChanged(reflections: ReflectionAnswers): void {
    if (!isBackendEnabled) return;
    buffer = { ...buffer, reflections };
    const sessionId = state.sessionId;
    if (!sessionId) return;
    void saveReflections(sessionId, reflections).then(({ error }) => {
      if (error) console.warn('[backend] simpan refleksi', error);
    });
  },

  /** After sign-in: replay a stashed guest save. Safe to call repeatedly. */
  async flushPendingGuestSave(): Promise<void> {
    if (!isBackendEnabled || !currentUser || flushInflight) return;
    const stash = readStash();
    if (!stash) {
      if (state.pendingGuestSave) setState({ pendingGuestSave: false });
      return;
    }

    flushInflight = true;
    try {
      let sessionId: string | null = stash.sessionId;
      let result: CompletionResult | null = null;

      if (sessionId) {
        for (const answer of dedupeAnswers(stash.answers)) {
          await submitChoiceAnswer(sessionId, answer.chapterIndex, answer.optionLabel);
        }
        const completed = await completeSession(sessionId, stash.stats);
        if (completed.data && !completed.error) {
          result = completed.data;
        } else {
          sessionId = null;
        }
      }

      if (!sessionId) {
        const started = await startSession(stash.preSurvey);
        if (!started.sessionId) {
          setState({
            lastError: started.error ?? 'Sesi permainan tidak bisa dimulai.',
          });
          return;
        }
        sessionId = started.sessionId;
        for (const answer of dedupeAnswers(stash.answers)) {
          await submitChoiceAnswer(sessionId, answer.chapterIndex, answer.optionLabel);
        }
        const completed = await completeSession(sessionId, stash.stats);
        if (!completed.data || completed.error) {
          setState({
            lastError: completed.error ?? 'Hasil permainan gagal disimpan.',
          });
          return;
        }
        result = completed.data;
      }

      const activeSessionId: string = sessionId;
      if (stash.postSurvey) {
        await saveSurvey(activeSessionId, 'post', stash.postSurvey);
      }
      if (stash.reflections) {
        await saveReflections(activeSessionId, stash.reflections);
      }

      removeStash();
      setState({
        pendingGuestSave: false,
        lastResult: result ?? state.lastResult,
        lastError: null,
        ...(state.sessionId ? {} : { status: 'in_session' as GameSyncStatus }),
      });
    } catch (err) {
      console.warn('[backend] flushPendingGuestSave', err);
      setState({ lastError: 'Hasil permainan gagal disimpan.' });
    } finally {
      flushInflight = false;
    }
  },
};
