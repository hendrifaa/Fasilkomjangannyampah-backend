/**
 * supabase/tests/live_e2e.ts — LIVE end-to-end test against a real Supabase project.
 *
 * Reads VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY from the repo .env (never
 * hardcoded). Mirrors the exact calls src/backend/* makes (same RPC names,
 * payloads and signup metadata as src/backend/auth.tsx).
 *
 * Usage:
 *   bun supabase/tests/live_e2e.ts phase1   # register users, full flow, RLS probes
 *   (between phases: promote user A to admin via Management API SQL)
 *   bun supabase/tests/live_e2e.ts phase2   # admin analytics tests, logout test
 *
 * Exit code = number of failed checks.
 */
import { createClient } from '@supabase/supabase-js';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';

// Repo root is two levels up from supabase/tests/
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const STATE = join(tmpdir(), 'live_state.json');

const envText = readFileSync(join(REPO, '.env'), 'utf8');
const SUPABASE_URL = envText.match(/VITE_SUPABASE_URL="([^"]+)"/)?.[1];
const ANON_KEY = envText.match(/VITE_SUPABASE_ANON_KEY="([^"]+)"/)?.[1];
if (!SUPABASE_URL || !ANON_KEY) {
  console.error('FATAL: VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY missing from .env');
  process.exit(2);
}

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail = ''): void {
  if (cond) {
    pass++;
    console.log(`  PASS  ${name}`);
  } else {
    fail++;
    console.log(`  FAIL  ${name}${detail ? '  [' + detail + ']' : ''}`);
  }
}
/** Single-row RPCs may come back as object or 1-element array depending on SQL return type. */
function one<T>(d: unknown): T {
  return (Array.isArray(d) ? d[0] : d) as T;
}
function rpcErr(e: { message?: string } | null): string {
  return JSON.stringify(e ?? {});
}

type Phase1State = {
  emailA: string;
  emailB: string;
  password: string;
  uidA: string;
  uidB: string;
  sid2: string;
  total_score: number;
  final_grade: string;
};

const PASSWORD = 'LiveTest!2026';

async function phase1(): Promise<void> {
  const ts = Date.now();
  const emailA = `live.a.${ts}@example.com`;
  const emailB = `live.b.${ts}@example.com`;
  const sbA = createClient(SUPABASE_URL!, ANON_KEY!);
  const sbB = createClient(SUPABASE_URL!, ANON_KEY!);
  const sbAnon = createClient(SUPABASE_URL!, ANON_KEY!);

  console.log('--- T1-T3: register + login + profile (user A, mirrors auth.tsx) ---');
  const { data: suA, error: e1 } = await sbA.auth.signUp({
    email: emailA,
    password: PASSWORD,
    options: { data: { username: 'alice_live', display_name: 'Alice Live' } },
  });
  check('T1 signUp A succeeds', !e1 && !!suA.user, rpcErr(e1));
  const uidA = suA.user?.id ?? '';
  const { data: siA, error: e2 } = await sbA.auth.signInWithPassword({ email: emailA, password: PASSWORD });
  check('T2 signIn A returns session', !e2 && !!siA.session?.access_token, rpcErr(e2));
  const { data: profA, error: e3 } = await sbA.from('profiles').select('*').eq('id', uidA).single();
  check(
    'T3 profile auto-created (username/display_name/role=user/share=false)',
    !e3 && profA?.username === 'alice_live' && profA?.display_name === 'Alice Live' && profA?.role === 'user' && profA?.share_answers === false,
    rpcErr(e3) + ' ' + JSON.stringify(profA),
  );

  console.log('--- T4: register user B (privacy/RLS probe account) ---');
  const { data: suB, error: e4 } = await sbB.auth.signUp({
    email: emailB,
    password: PASSWORD,
    options: { data: { username: 'bob_live', display_name: 'Bob Live' } },
  });
  check('T4 signUp B succeeds', !e4 && !!suB.user, rpcErr(e4));
  const uidB = suB.user?.id ?? '';
  const { error: e5 } = await sbB.auth.signInWithPassword({ email: emailB, password: PASSWORD });
  check('T4 signIn B succeeds', !e5, rpcErr(e5));

  console.log('--- T5-T6: session lifecycle (start, stale-abandon) ---');
  const { data: s1, error: e6 } = await sbA.rpc('start_game_session', { p_pre_survey: 'kadang' });
  check('T5 start_game_session #1', !e6 && !!one<{ session_id?: string }>(s1)?.session_id, rpcErr(e6));
  const sid1 = one<{ session_id: string }>(s1).session_id;
  const { data: s2, error: e7 } = await sbA.rpc('start_game_session', { p_pre_survey: 'kadang' });
  check('T6 start_game_session #2', !e7 && !!one<{ session_id?: string }>(s2)?.session_id, rpcErr(e7));
  const sid2 = one<{ session_id: string }>(s2).session_id;
  const { data: row1 } = await sbA.from('game_sessions').select('status').eq('id', sid1).single();
  check('T6 stale in_progress session marked abandoned', row1?.status === 'abandoned', String(row1?.status));

  console.log('--- T7-T9: answer submission (server-derived deltas, duplicates, ownership) ---');
  const triples: Array<[string, string]> = [
    ['q_ch1', 'A'],
    ['q_ch2', 'A'],
    ['q_ch3', 'A'],
  ];
  for (const [q, label] of triples) {
    const { data, error } = await sbA.rpc('submit_answer', {
      p_session_id: sid2,
      p_question_id: q,
      p_option_label: label,
    });
    const d = one<{ score_delta?: number; cleanliness_penalty?: number; answer_order?: number }>(data);
    check(
      `T7 submit ${q}_${label} -> delta 10, penalty 0`,
      !error && d?.score_delta === 10 && d?.cleanliness_penalty === 0,
      rpcErr(error) + ' ' + JSON.stringify(data),
    );
  }
  const { error: dupErr } = await sbA.rpc('submit_answer', {
    p_session_id: sid2,
    p_question_id: 'q_ch1',
    p_option_label: 'B',
  });
  const dupMsg = rpcErr(dupErr).toLowerCase();
  check('T8 duplicate answer rejected (already_answered)', !!dupErr && (dupMsg.includes('already_answered') || dupMsg.includes('already') || dupMsg.includes('sudah')), rpcErr(dupErr));
  const { error: crossErr } = await sbB.rpc('submit_answer', {
    p_session_id: sid2,
    p_question_id: 'q_ch1',
    p_option_label: 'A',
  });
  check('T9 cross-user submit on foreign session rejected', !!crossErr, rpcErr(crossErr));

  console.log('--- T10: surveys + reflections inserts (owner RLS) ---');
  const { error: survErr } = await sbA.from('user_surveys').insert({
    user_id: uidA,
    session_id: sid2,
    phase: 'post',
    answer: 'ya_selalu',
  });
  check('T10 post-survey insert by owner', !survErr, rpcErr(survErr));
  const { error: r1 } = await sbA.from('user_reflections').insert({
    session_id: sid2,
    user_id: uidA,
    reflection_question: 'feelingOthersTrash',
    reflection_answer: 'Tes refleksi privat',
    is_public: false,
  });
  const { error: r2 } = await sbA.from('user_reflections').insert({
    session_id: sid2,
    user_id: uidA,
    reflection_question: 'habitToChange',
    reflection_answer: 'Tes refleksi publik',
    is_public: true,
  });
  check('T10 reflections inserted (private + public)', !r1 && !r2, rpcErr(r1) || rpcErr(r2));

  console.log('--- T11-T12: trusted completion + idempotency ---');
  const stats = {
    action_points: 388,
    disposed_trash: 26,
    completed_wipes: 3,
    completed_tidies: 8,
    completed_returns: 4,
    completed_spots: 6,
  };
  const { data: compRaw, error: eC } = await sbA.rpc('complete_game_session', { p_session_id: sid2, p_stats: stats });
  const comp = one<{
    total_score: number;
    responsibility_score: number;
    cleanliness_score: number;
    completed_spots: number;
    final_grade: string;
    achievements: string[];
  }>(compRaw);
  check('T11 complete_game_session succeeds', !eC && !!comp, rpcErr(eC));
  check(
    'T11 scores in range + composite formula total=round((resp+clean)/2)',
    !!comp && comp.total_score >= 0 && comp.total_score <= 100 && comp.total_score === Math.round((comp.responsibility_score + comp.cleanliness_score) / 2),
    JSON.stringify(comp),
  );
  check('T11 valid grade + spots=6', !!comp && ['S', 'A', 'B', 'C', 'D'].includes(comp.final_grade) && comp.completed_spots === 6, JSON.stringify(comp));
  check('T11 at least one achievement earned', !!comp && Array.isArray(comp.achievements) && comp.achievements.length >= 1, JSON.stringify(comp?.achievements));
  console.log(`        > result: total=${comp?.total_score} resp=${comp?.responsibility_score} clean=${comp?.cleanliness_score} grade=${comp?.final_grade} achievements=${JSON.stringify(comp?.achievements)}`);

  const { data: compRaw2, error: eC2 } = await sbA.rpc('complete_game_session', { p_session_id: sid2, p_stats: stats });
  const comp2 = one<{ total_score: number; responsibility_score: number; cleanliness_score: number; achievements: string[] }>(compRaw2);
  check('T12 second completion is idempotent (same scores)', !eC2 && !!comp2 && comp2.total_score === comp.total_score && comp2.responsibility_score === comp.responsibility_score, rpcErr(eC2));
  check(
    'T12 no duplicate achievements on re-complete',
    !!comp2 && Array.isArray(comp2.achievements) && (comp2.achievements.length === 0 || JSON.stringify([...comp2.achievements].sort()) === JSON.stringify([...comp.achievements].sort())),
    JSON.stringify(comp2?.achievements),
  );
  const { count: rc } = await sbA.from('game_results').select('*', { count: 'exact', head: true }).eq('session_id', sid2);
  check('T12 exactly one game_results row', rc === 1, String(rc));

  console.log('--- T13: invalid stats rejected server-side + abandon rpc ---');
  const { data: s3 } = await sbA.rpc('start_game_session', { p_pre_survey: null });
  const sid3 = one<{ session_id: string }>(s3).session_id;
  for (const [q, label] of triples) {
    await sbA.rpc('submit_answer', { p_session_id: sid3, p_question_id: q, p_option_label: label });
  }
  const { error: badErr } = await sbA.rpc('complete_game_session', {
    p_session_id: sid3,
    p_stats: { ...stats, disposed_trash: 99 },
  });
  check('T13 tampered stats (trash=99) rejected', !!badErr, rpcErr(badErr));
  const { data: abd, error: abdErr } = await sbA.rpc('abandon_game_session', { p_session_id: sid3 });
  check('T13 abandon_game_session returns true', !abdErr && abd === true, rpcErr(abdErr) + ' ' + JSON.stringify(abd));

  console.log('--- T14: direct tampering blocked by RLS/grants ---');
  const { data: upd1 } = await sbA.from('game_results').update({ total_score: 100 }).eq('session_id', sid2).select();
  check('T14 cannot UPDATE game_results as client', (upd1?.length ?? 0) === 0, JSON.stringify(upd1));
  const { data: upd2 } = await sbA.from('game_sessions').update({ total_score: 100 }).eq('id', sid2).select();
  check('T14 cannot UPDATE game_sessions score as client', (upd2?.length ?? 0) === 0, JSON.stringify(upd2));
  const { data: upd3, error: upd3Err } = await sbA.from('profiles').update({ role: 'admin' }).eq('id', uidA).select();
  const { data: pAfter } = await sbA.from('profiles').select('role').eq('id', uidA).single();
  check('T14 cannot self-promote to admin', ((upd3?.length ?? 0) === 0 || !!upd3Err) && pAfter?.role === 'user', JSON.stringify(upd3) + ' ' + rpcErr(upd3Err));

  console.log('--- T15: personal history ---');
  const { data: hist } = await sbA.from('game_sessions').select('id,status,total_score,final_grade').eq('user_id', uidA);
  const completedRows = (hist ?? []).filter((h) => h.status === 'completed');
  check('T15 history has 3 sessions, exactly 1 completed', hist?.length === 3 && completedRows.length === 1, JSON.stringify(hist));
  check('T15 completed row carries score + grade', completedRows[0]?.total_score === comp.total_score && completedRows[0]?.final_grade === comp.final_grade, JSON.stringify(completedRows[0]));

  console.log('--- T16: cross-user table reads blocked ---');
  const { data: bSees } = await sbB.from('game_sessions').select('id').eq('user_id', uidA);
  check('T16 B cannot read A game_sessions', (bSees?.length ?? 0) === 0, JSON.stringify(bSees));
  const { data: bRes } = await sbB.from('user_reflections').select('id').eq('user_id', uidA);
  check('T16 B cannot read A user_reflections', (bRes?.length ?? 0) === 0, JSON.stringify(bRes));
  const { data: bRes2 } = await sbB.from('user_reflections').select('*');
  check('T16 B reflection read returns only own (none)', (bRes2?.length ?? 0) === 0, JSON.stringify(bRes2));
  const { data: bProf } = await sbB.from('profiles').select('*').eq('id', uidA);
  const leaky = (bProf ?? []).some((r) => 'email' in r || 'password' in r || 'encrypted' in r);
  check('T16 profile read (if public) exposes no email/password fields', !leaky, JSON.stringify(bProf));

  console.log('--- T17: public answers privacy gate (share_answers toggle) ---');
  const { data: pub1, error: p1e } = await sbB.rpc('get_public_session_answers', { p_session_id: sid2 });
  check('T17 hidden when share_answers=false', !p1e && (pub1?.length ?? 0) === 0, rpcErr(p1e) + ' ' + JSON.stringify(pub1));
  const { data: own1 } = await sbA.rpc('get_public_session_answers', { p_session_id: sid2 });
  check('T17 owner sees own 3 answers', (own1?.length ?? 0) === 3, JSON.stringify(own1));
  await sbA.from('profiles').update({ share_answers: true }).eq('id', uidA);
  const { data: pub2 } = await sbB.rpc('get_public_session_answers', { p_session_id: sid2 });
  check('T17 visible to others when share_answers=true', (pub2?.length ?? 0) === 3, JSON.stringify(pub2));
  check('T17 public answers leak no emails', !JSON.stringify(pub2 ?? []).includes('@example.com'));
  await sbA.from('profiles').update({ share_answers: false }).eq('id', uidA);
  const { data: pub3 } = await sbB.rpc('get_public_session_answers', { p_session_id: sid2 });
  check('T17 toggle off hides again', (pub3?.length ?? 0) === 0, JSON.stringify(pub3));

  console.log('--- T18: reflections privacy (public-only for others, all for owner) ---');
  const { data: reflB } = await sbB.rpc('get_public_reflections', { p_session_id: sid2 });
  check('T18 B sees exactly the 1 public reflection', (reflB?.length ?? 0) === 1 && (reflB?.[0]?.is_public ?? reflB?.[0]?.reflection_answer?.includes('publik')), JSON.stringify(reflB));
  const { data: reflA } = await sbA.rpc('get_public_reflections', { p_session_id: sid2 });
  check('T18 A sees both own reflections', (reflA?.length ?? 0) === 2, JSON.stringify(reflA));

  console.log('--- T19: leaderboard (anon, all/week/day, tie-break order) ---');
  const { data: lbAll, error: lbErr } = await sbAnon.rpc('get_leaderboard', { p_period: 'all' });
  check('T19 leaderboard callable by pure anon', !lbErr && Array.isArray(lbAll), rpcErr(lbErr));
  const rowA = (lbAll ?? []).find((r: { user_id: string }) => r.user_id === uidA);
  check(
    'T19 A present with correct best_score/grade/completed_games',
    !!rowA && rowA.best_score === comp.total_score && rowA.final_grade === comp.final_grade && rowA.completed_games >= 1,
    JSON.stringify(rowA),
  );
  const sorted = (lbAll ?? []).every((r: { best_score: number }, i: number) => i === 0 || (lbAll as any[])[i - 1].best_score >= r.best_score);
  const denseRanks = (lbAll ?? []).every((r: { rank: number }, i: number) => r.rank === i + 1);
  check('T19 rows sorted desc with dense ranks 1..n', sorted && denseRanks, JSON.stringify((lbAll ?? []).map((r: any) => [r.rank, r.best_score])));
  for (const per of ['week', 'day']) {
    const { data: lb } = await sbAnon.rpc('get_leaderboard', { p_period: per });
    check(`T19 '${per}' window contains A (completed today)`, !!lb && (lb as any[]).some((r) => r.user_id === uidA), rpcErr(lb as any));
  }
  check('T19 no emails on leaderboard', !JSON.stringify(lbAll ?? []).includes('@example.com'));

  console.log('--- T20: player stats (owner vs non-owner survey visibility) ---');
  const { data: stA, error: stErr } = await sbA.rpc('get_player_stats', { p_user_id: uidA });
  check('T20 stats: completed=1, total>=2, abandoned>=1', !stErr && stA?.completed_games === 1 && (stA?.total_games ?? 0) >= 2 && (stA?.abandoned_games ?? 0) >= 1, rpcErr(stErr) + ' ' + JSON.stringify(stA));
  check('T20 highest_score matches completion', stA?.highest_score === comp.total_score, JSON.stringify(stA));
  check(
    'T20 owner sees survey comparison (pre+post counts)',
    stA?.survey_comparison !== null && (stA?.survey_comparison?.pre_count ?? 0) >= 1 && (stA?.survey_comparison?.post_count ?? 0) >= 1,
    JSON.stringify(stA?.survey_comparison),
  );
  const { data: stB } = await sbB.rpc('get_player_stats', { p_user_id: uidA });
  check('T20 non-owner gets survey_comparison=null', stB?.survey_comparison === null, JSON.stringify(stB?.survey_comparison));

  console.log('--- T21: achievements persisted ---');
  const { data: ach } = await sbA.from('user_achievements').select('achievement_id, earned_at').eq('user_id', uidA);
  check('T21 >=1 achievement rows for A', (ach?.length ?? 0) >= 1, JSON.stringify(ach));

  console.log('--- T22: admin RBAC negatives (before promotion) ---');
  const { data: isA } = await sbA.rpc('is_admin');
  const { data: isB } = await sbB.rpc('is_admin');
  check('T22 is_admin(A)=false, is_admin(B)=false pre-promotion', isA === false && isB === false, JSON.stringify({ isA, isB }));
  const { error: admB } = await sbB.rpc('get_admin_analytics');
  const admBMsg = rpcErr(admB).toLowerCase();
  check('T22 non-admin denied get_admin_analytics (not_admin)', !!admB && admBMsg.includes('not_admin'), rpcErr(admB));

  const state: Phase1State = { emailA, emailB, password: PASSWORD, uidA, uidB, sid2, total_score: comp.total_score, final_grade: comp.final_grade };
  writeFileSync(STATE, JSON.stringify(state, null, 2));
  console.log(`\nSTATE saved -> ${STATE}`);
  console.log(`PHASE1 RESULT: ${pass} passed, ${fail} failed`);
  process.exit(fail === 0 ? 0 : 1);
}

async function phase2(): Promise<void> {
  const state: Phase1State = JSON.parse(readFileSync(STATE, 'utf8'));
  const sbA = createClient(SUPABASE_URL!, ANON_KEY!);
  const sbB = createClient(SUPABASE_URL!, ANON_KEY!);
  const { error: e1 } = await sbA.auth.signInWithPassword({ email: state.emailA, password: state.password });
  const { error: e2 } = await sbB.auth.signInWithPassword({ email: state.emailB, password: state.password });
  check('T23 re-login A and B', !e1 && !e2, rpcErr(e1) + rpcErr(e2));

  console.log('--- T23-T25: admin flow after SQL promotion ---');
  const { data: isA } = await sbA.rpc('is_admin');
  check('T23 is_admin(A)=true after promotion', isA === true, JSON.stringify(isA));
  const { data: adm, error: admErr } = await sbA.rpc('get_admin_analytics');
  check('T24 admin analytics succeeds for admin', !admErr && !!adm, rpcErr(admErr));
  check(
    'T24 analytics aggregates sane (players>=2, sessions>=3, completed>=1)',
    (adm?.total_players ?? 0) >= 2 && (adm?.total_sessions ?? 0) >= 3 && (adm?.completed_sessions ?? 0) >= 1,
    JSON.stringify(adm),
  );
  const top = adm?.top_answers ?? [];
  check('T24 top_answers populated (q_ch1 pick_count>=1, percent 0..100)', top.length >= 1 && top.some((t: any) => t.question_id === 'q_ch1' && t.pick_count >= 1 && t.pick_percent >= 0 && t.pick_percent <= 100), JSON.stringify(top));
  check('T24 analytics leaks no emails', !JSON.stringify(adm ?? {}).includes('@example.com'));

  const { data: isB2 } = await sbB.rpc('is_admin');
  const { error: admB2 } = await sbB.rpc('get_admin_analytics');
  check('T25 B still non-admin and denied analytics after A promoted', isB2 === false && !!admB2, JSON.stringify({ isB2, admB2: rpcErr(admB2) }));

  console.log('--- T26: leaderboard still healthy post-promotion ---');
  const { data: lb } = await sbA.rpc('get_leaderboard', { p_period: 'all' });
  check('T26 leaderboard contains A', !!lb && (lb as any[]).some((r) => r.user_id === state.uidA), rpcErr(lb as any));

  console.log('--- T27: logout invalidates session ---');
  await sbA.auth.signOut();
  const { error: afterOut } = await sbA.rpc('get_admin_analytics');
  check('T27 after signOut, admin RPC denied (anon)', !!afterOut, rpcErr(afterOut));
  const { data: histAfter } = await sbA.from('game_sessions').select('id');
  check('T27 after signOut, no private rows visible to anon', (histAfter?.length ?? 0) === 0, JSON.stringify(histAfter));

  console.log(`\nPHASE2 RESULT: ${pass} passed, ${fail} failed`);
  process.exit(fail === 0 ? 0 : 1);
}

const phase = process.argv[2];
if (phase === 'phase1') {
  phase1().catch((e) => {
    console.error('PHASE1 CRASH:', e);
    process.exit(3);
  });
} else if (phase === 'phase2') {
  phase2().catch((e) => {
    console.error('PHASE2 CRASH:', e);
    process.exit(3);
  });
} else {
  console.error('usage: bun live_e2e.ts phase1|phase2');
  process.exit(2);
}
