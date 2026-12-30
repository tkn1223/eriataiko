import 'server-only';

import { createSupabaseServerClient } from '@/db/server';
import type { ParticipantsViewInput } from '@/usecases/build-participants-view';

/**
 * 参加者一覧（`/participants`）が読む DB の行。**読み取りだけ**（`createSupabaseServerClient()`）。
 * 想定は 4 チーム × 3 部 × 6 名。上限は入場画面の名前選び（`src/db/entry-options.ts`）とそろえる。
 */
const MAX_PARTICIPANTS = 500;
const MAX_TEAMS = 50;
const MAX_DIVISIONS = 50;

export async function findParticipantsData(competitionId: string): Promise<ParticipantsViewInput> {
  const supabase = createSupabaseServerClient();

  const [participants, teams, divisions] = await Promise.all([
    supabase
      .from('participants')
      .select(
        'id, team_id, division_id, roster_order, level_comment, enthusiasm, players!inner(player_number, name)'
      )
      .eq('competition_id', competitionId)
      .limit(MAX_PARTICIPANTS),
    supabase
      .from('teams')
      .select('id, team_number, name, sort_order')
      .eq('competition_id', competitionId)
      .order('sort_order')
      .limit(MAX_TEAMS),
    supabase
      .from('divisions')
      .select('id, name, sort_order')
      .eq('competition_id', competitionId)
      .order('sort_order')
      .limit(MAX_DIVISIONS),
  ]);

  if (participants.error) throw new Error(participants.error.message);
  if (teams.error) throw new Error(teams.error.message);
  if (divisions.error) throw new Error(divisions.error.message);

  return {
    participants: (participants.data ?? []).map((row) => ({
      id: row.id,
      name: row.players.name,
      playerNumber: row.players.player_number,
      teamId: row.team_id,
      divisionId: row.division_id,
      rosterOrder: row.roster_order,
      levelComment: row.level_comment,
      enthusiasm: row.enthusiasm,
    })),
    teams: (teams.data ?? []).map((row) => ({
      id: row.id,
      teamNumber: row.team_number,
      name: row.name,
      sortOrder: row.sort_order,
    })),
    divisions: (divisions.data ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      sortOrder: row.sort_order,
    })),
  };
}

/**
 * 参加者一覧に出る人数（対戦表の上のリンク用）。名前は読まず、数だけを聞く（通信量のため）。
 * 「チームも部も空の人（試合に出ない係の人）は数えない」は、
 * 一覧の組み立て（`src/usecases/build-participants-view.ts`）と同じ決まり。変えるときは両方直す。
 */
export async function countListedParticipants(competitionId: string): Promise<number> {
  const { count, error } = await createSupabaseServerClient()
    .from('participants')
    .select('id', { count: 'exact', head: true })
    .eq('competition_id', competitionId)
    .or('team_id.not.is.null,division_id.not.is.null');
  if (error) throw new Error(error.message);
  if (count === null) throw new Error('参加者の人数を読めませんでした');
  return count;
}
