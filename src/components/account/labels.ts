/**
 * Label maps + defensive normalisers for data shapes that come back from the
 * backend RPCs. The RPC payloads are documented in src/backend/types.ts; the
 * normalisers accept the plausible wire shapes (array of rows OR a plain
 * object) so the UI never crashes on an empty / unexpected payload.
 */

export const SURVEY_LABELS: Record<string, string> = {
  ya_selalu: 'Ya, selalu',
  kadang: 'Kadang-kadang',
  belum: 'Belum terbiasa',
};

export const REFLECTION_LABELS: Record<string, string> = {
  feelingOthersTrash: 'Perasaan saat membereskan tempat orang lain',
  habitToChange: 'Kebiasaan yang mau diubah',
  whyUserResponsibility: 'Kenapa kebersihan itu tanggung jawab pengguna',
};

export function surveyLabel(value: string | null | undefined): string {
  if (!value) return 'Belum dijawab';
  return SURVEY_LABELS[value] ?? value;
}

/** Unwrap `{ data: T[] }` / `T[]` into an array, otherwise []. */
export function extractArray(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === 'object') {
    const data = (raw as Record<string, unknown>).data;
    if (Array.isArray(data)) return data;
  }
  return [];
}

export interface NormalizedSurvey {
  phase: 'pre' | 'post';
  answer: string;
}

/** Accepts `[{phase, answer}]`, `{ pre, post }` or `{ data: ... }`. */
export function normalizeSurveys(raw: unknown): NormalizedSurvey[] {
  const out: NormalizedSurvey[] = [];
  const push = (phase: unknown, answer: unknown) => {
    if (phase !== 'pre' && phase !== 'post') return;
    if (typeof answer !== 'string' || !answer) return;
    out.push({ phase, answer });
  };

  const items = extractArray(raw);
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    push(rec.phase, rec.answer);
  }

  if (out.length === 0 && raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const root = raw as Record<string, unknown>;
    const rec =
      root.data && typeof root.data === 'object' && !Array.isArray(root.data)
        ? (root.data as Record<string, unknown>)
        : root;
    push('pre', rec.pre);
    push('post', rec.post);
  }

  // Keep a stable order: pre first, post second.
  return out.sort((a, b) => (a.phase === b.phase ? 0 : a.phase === 'pre' ? -1 : 1));
}

export interface NormalizedReflection {
  key: string;
  text: string;
  isPublic: boolean;
}

/** Accepts `[{reflection_question, reflection_answer, is_public}]` or a record. */
export function normalizeReflections(raw: unknown): NormalizedReflection[] {
  const out: NormalizedReflection[] = [];

  for (const item of extractArray(raw)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const key =
      typeof rec.reflection_question === 'string' ? rec.reflection_question : '';
    const text =
      typeof rec.reflection_answer === 'string' ? rec.reflection_answer : '';
    if (!text) continue;
    out.push({ key, text, isPublic: rec.is_public !== false });
  }

  if (out.length === 0 && raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const root = raw as Record<string, unknown>;
    const rec =
      root.data && typeof root.data === 'object' && !Array.isArray(root.data)
        ? (root.data as Record<string, unknown>)
        : root;
    for (const key of Object.keys(REFLECTION_LABELS)) {
      const value = rec[key];
      if (typeof value === 'string' && value) {
        out.push({ key, text: value, isPublic: true });
      }
    }
  }

  return out;
}

export interface NormalizedAnswer {
  questionTitle: string;
  optionLabel: string;
  optionText: string;
  scoreDelta: number;
  answerOrder: number;
}

/** Accepts UserAnswerWithText rows (or anything close enough). */
export function normalizeAnswers(raw: unknown): NormalizedAnswer[] {
  const out: NormalizedAnswer[] = [];
  for (const item of extractArray(raw)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const questionTitle =
      typeof rec.question_title === 'string'
        ? rec.question_title
        : typeof rec.question_id === 'string'
          ? rec.question_id
          : 'Pertanyaan';
    const optionText =
      typeof rec.option_text === 'string' ? rec.option_text : '';
    if (!optionText) continue;
    out.push({
      questionTitle,
      optionLabel:
        typeof rec.option_label === 'string' ? rec.option_label : '',
      optionText,
      scoreDelta: typeof rec.score_delta === 'number' ? rec.score_delta : 0,
      answerOrder:
        typeof rec.answer_order === 'number' ? rec.answer_order : out.length + 1,
    });
  }
  return out.sort((a, b) => a.answerOrder - b.answerOrder);
}

export function reflectionLabel(key: string): string {
  return REFLECTION_LABELS[key] ?? key ?? 'Refleksi';
}
