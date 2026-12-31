import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
import {
  MOCK_HELD_ON,
  MOCK_PLAYER_NUMBERS,
  buildMockPlan,
  resetMockCompetition,
  sampleScore,
} from '../scripts/lib/mock-competition.mjs';
import { MOCK_HELD_ON as APP_MOCK_HELD_ON } from '@/config/mock';
import { fakeDb, type FakeTables } from './helpers/fake-db';

/**
 * 試し用の大会の中身と、「試し用の大会以外には手を出さない」こと（データベースは触らない）。
 * 仕様: docs/specs/2026-12-31-mock-competition.md
 */

const grid: string[][] = JSON.parse(readFileSync('tests/fixtures/fifth-draw-sheet.json', 'utf8'));

function plan() {
  const result = buildMockPlan(grid);
  expect(result.problems).toEqual([]);
  return result.plan!;
}

const mockRow = { id: 'mock', held_on: '2000-01-01', is_current: false };
const realRow = { id: 'real', held_on: '2027-01-22', is_current: true };

const matchRow = (id: string, competitionId: string, stage = '前哨戦', order = 1) => ({
  id,
  court_number: 1,
  order_in_court: order,
  matchups: { stages: { competition_id: competitionId, name: stage } },
});

/** 取り込みは本物を使わず、呼ばれたことだけを覚える */
const importer = () => vi.fn(async () => ({ competitionId: 'mock', replaced: true, counts: {} }));

describe('試し用の大会の中身', () => {
  test('開催日 2000-01-01、前哨戦 36・団体戦 54・72 人（選手番号 9001〜9072）', () => {
    const built = plan();
    const count = (stage: string) =>
      built.matchups.filter((m) => m.stage === stage).flatMap((m) => m.matches).length;

    expect(MOCK_HELD_ON).toBe('2000-01-01');
    expect(APP_MOCK_HELD_ON).toBe(MOCK_HELD_ON);
    expect(built.competition.heldOn).toBe(MOCK_HELD_ON);
    expect(count('前哨戦')).toBe(36);
    expect(count('団体戦')).toBe(54);
    expect(built.players.map((p) => p.playerNumber).sort((a, b) => a - b)).toEqual(
      Array.from({ length: 72 }, (_, i) => 9001 + i)
    );
    expect(MOCK_PLAYER_NUMBERS).toHaveLength(72);
    expect(new Set(built.players.map((p) => p.name)).size).toBe(72);
  });

  test('見本の点は 15 点 1 セットで、いつも同じ。勝ち負けがばらける', () => {
    const scores = Array.from({ length: 36 }, (_, i) => sampleScore(i));

    for (const { sideAScore, sideBScore } of scores) {
      expect(Math.max(sideAScore, sideBScore)).toBe(15);
      expect(Math.min(sideAScore, sideBScore)).toBeGreaterThanOrEqual(0);
      expect(Math.min(sideAScore, sideBScore)).toBeLessThanOrEqual(14);
    }
    expect(scores.filter((s) => s.sideAScore === 15).length).toBeGreaterThan(10);
    expect(scores.filter((s) => s.sideBScore === 15).length).toBeGreaterThan(10);
    expect(Array.from({ length: 36 }, (_, i) => sampleScore(i))).toEqual(scores);
  });
});

describe('最初に戻す', () => {
  const tables = (): FakeTables => ({
    competitions: [mockRow, realRow],
    players: [],
    matches: [
      matchRow('mock-pre', 'mock'),
      matchRow('mock-team', 'mock', '団体戦', 5),
      matchRow('real-match', 'real'),
    ],
  });

  test('消すのは試し用の大会の試合だけで、前哨戦に点を入れて終了にする', async () => {
    const data = tables();
    const { db, writes } = fakeDb(data);
    const importPlan = vi.fn(async () => {
      // 取り込みが試合を作り直したことにする
      data.matches.push(matchRow('new-pre', 'mock'), matchRow('new-team', 'mock', '団体戦', 5));
      return { competitionId: 'mock', replaced: true, counts: {} };
    });

    await resetMockCompetition(db, plan(), { importPlan });

    const deleted = writes.filter((w) => w.op === 'delete');
    expect(deleted.map((w) => w.table)).toEqual(['matches']);
    expect(deleted[0].ids).toEqual(['mock-pre', 'mock-team']);
    const scores = writes.find((w) => w.table === 'game_scores')!.payload as { match_id: string }[];
    expect(scores.map((s) => s.match_id)).toEqual(['new-pre']);
    const update = writes.find((w) => w.op === 'update')!;
    expect(update.ids).toEqual(['new-pre']);
    expect(update.payload).toMatchObject({ status: 'done' });
    expect((update.payload as { finished_at: string }).finished_at).toBeTruthy();
    expect(writes.flatMap((w) => w.ids)).not.toContain('real-match');
  });

  test('開催日 2000-01-01 の大会が「いまの大会」になっていたら、何もせず止まる', async () => {
    const data = tables();
    data.competitions = [{ ...mockRow, is_current: true }];
    const { db, writes } = fakeDb(data);
    const importPlan = importer();

    await expect(resetMockCompetition(db, plan(), { importPlan })).rejects.toThrow(/いまの大会/);
    expect(writes).toEqual([]);
    expect(importPlan).not.toHaveBeenCalled();
  });

  test('開催日が 2000-01-01 でない中身は、入れずに止まる', async () => {
    const { db, writes } = fakeDb(tables());
    const importPlan = importer();
    const wrong = plan();
    wrong.competition.heldOn = '2027-01-22';

    await expect(resetMockCompetition(db, wrong, { importPlan })).rejects.toThrow(/2000-01-01/);
    expect(writes).toEqual([]);
    expect(importPlan).not.toHaveBeenCalled();
  });

  test('選手番号 9001〜9072 が本物の大会の人に使われていたら、何もせず止まる', async () => {
    const data = tables();
    data.players = [
      { player_number: 9005, name: '本物さん', participants: [{ competitions: realRow }] },
    ];
    const { db, writes } = fakeDb(data);
    const importPlan = importer();

    await expect(resetMockCompetition(db, plan(), { importPlan })).rejects.toThrow(/9005/);
    expect(writes).toEqual([]);
    expect(importPlan).not.toHaveBeenCalled();
  });

  test('どの大会にも出ていない人でも、試し用の名前でなければ、何もせず止まる', async () => {
    const data = tables();
    data.players = [{ player_number: 9005, name: '本物さん', participants: [] }];
    const { db, writes } = fakeDb(data);
    const importPlan = importer();

    await expect(resetMockCompetition(db, plan(), { importPlan })).rejects.toThrow(/9005/);
    expect(writes).toEqual([]);
    expect(importPlan).not.toHaveBeenCalled();
  });

  test('途中で失敗して、試し用の人だけが参加なしで残っていても、やり直せる', async () => {
    const data = tables();
    const first = plan().players.find((player) => player.playerNumber === 9001)!;
    data.players = [{ player_number: 9001, name: first.name, participants: [] }];
    const importPlan = importer();

    await resetMockCompetition(fakeDb(data).db, plan(), { importPlan });

    expect(importPlan).toHaveBeenCalledOnce();
  });
});
