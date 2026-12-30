import { classLabelsByDivisionId, type ClassLabel } from '@/domain/class-labels';

/**
 * 参加者一覧の組み立て（純粋な計算）。チーム → 部 → 人（選手番号順）。
 *
 * **選手番号は並べ替えに使うだけで、返す形には載せない。** 返したものはそのままブラウザへ渡る。
 *
 * 仕様: docs/specs/2026-12-30-staged-publish.md（PR 1）
 */

export type ParticipantsViewInput = {
  teams: { id: string; teamNumber: number; name: string; sortOrder: number }[];
  divisions: { id: string; name: string; sortOrder: number }[];
  participants: {
    id: string;
    name: string;
    playerNumber: number;
    teamId: string | null;
    divisionId: string | null;
  }[];
};

export type ParticipantPerson = { id: string; name: string };

/** 1 つの部のまとまり。部が空の人は divisionId も classLabel も null（「部未定」）。 */
export type ParticipantSection = {
  divisionId: string | null;
  divisionName: string;
  classLabel: ClassLabel | null;
  people: ParticipantPerson[];
};

/**
 * 1 枚のカード。teamName が null なのはチーム分けの無い大会だけ（見出しを出さない）。
 * 「チーム未定」は teamId も teamNumber も null で、名前だけを持つ。
 */
export type ParticipantGroup = {
  teamId: string | null;
  teamName: string | null;
  teamNumber: number | null;
  sections: ParticipantSection[];
};

export type ParticipantsView = {
  /** 一覧に出る人の数。 */
  total: number;
  teams: { id: string; teamNumber: number; name: string }[];
  divisions: { id: string; name: string }[];
  groups: ParticipantGroup[];
};

export function buildParticipantsView(input: ParticipantsViewInput): ParticipantsView {
  const teams = [...input.teams].sort((a, b) => a.sortOrder - b.sortOrder);
  const divisions = [...input.divisions].sort((a, b) => a.sortOrder - b.sortOrder);
  const classLabels = classLabelsByDivisionId(divisions);

  // チームも部も空の人は、試合に出ない係の人。一覧に出さず、人数にも数えない
  const listed = input.participants
    .filter((person) => person.teamId !== null || person.divisionId !== null)
    .sort((a, b) => a.playerNumber - b.playerNumber);

  function sectionsOf(members: typeof listed): ParticipantSection[] {
    const toPeople = (people: typeof listed) => people.map(({ id, name }) => ({ id, name }));
    const sections: ParticipantSection[] = divisions.map((division) => ({
      divisionId: division.id,
      divisionName: division.name,
      classLabel: classLabels.get(division.id) ?? null,
      people: toPeople(members.filter((person) => person.divisionId === division.id)),
    }));
    sections.push({
      divisionId: null,
      divisionName: '部未定',
      classLabel: null,
      people: toPeople(
        members.filter((person) => !person.divisionId || !classLabels.has(person.divisionId))
      ),
    });
    return sections.filter((section) => section.people.length > 0);
  }

  const teamIds = new Set(teams.map((team) => team.id));
  const noTeam = listed.filter((person) => !person.teamId || !teamIds.has(person.teamId));

  const groups: ParticipantGroup[] = [
    ...teams.map((team) => ({
      teamId: team.id,
      teamName: team.name,
      teamNumber: team.teamNumber,
      sections: sectionsOf(listed.filter((person) => person.teamId === team.id)),
    })),
    {
      teamId: null,
      teamName: teams.length > 0 ? 'チーム未定' : null,
      teamNumber: null,
      sections: sectionsOf(noTeam),
    },
  ].filter((group) => group.sections.length > 0);

  return {
    total: listed.length,
    teams: teams.map(({ id, teamNumber, name }) => ({ id, teamNumber, name })),
    divisions: divisions.map(({ id, name }) => ({ id, name })),
    groups,
  };
}
