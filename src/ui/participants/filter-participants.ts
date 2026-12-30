import { normalizeName } from '@/domain/name-search';
import type {
  ParticipantGroup,
  ParticipantPerson,
  ParticipantSection,
} from '@/usecases/build-participants-view';

/** 参加者一覧の検索と絞り込み。ブラウザの中の計算だけで、打つたびに通信しない。 */
export type ParticipantsFilter = {
  query: string;
  teamId: string | null;
  divisionId: string | null;
};

export const NO_FILTER: ParticipantsFilter = { query: '', teamId: null, divisionId: null };

export type ShownPerson = ParticipantPerson & { isHit: boolean };
export type ShownSection = Omit<ParticipantSection, 'people'> & { people: ShownPerson[] };
export type ShownGroup = Omit<ParticipantGroup, 'sections'> & {
  sections: ShownSection[];
  /** カードに出す人数。検索中は当たった人だけを数える。 */
  count: number;
};

export function filterParticipants(groups: ParticipantGroup[], filter: ParticipantsFilter) {
  const query = normalizeName(filter.query);
  const searching = query !== '';
  const isActive = searching || filter.teamId !== null || filter.divisionId !== null;

  const shown: ShownGroup[] = groups
    .filter((group) => filter.teamId === null || group.teamId === filter.teamId)
    .map((group) => {
      const sections = group.sections
        .filter((section) => filter.divisionId === null || section.divisionId === filter.divisionId)
        .map((section) => ({
          ...section,
          people: section.people.map((person) => ({
            ...person,
            isHit: searching && normalizeName(person.name).includes(query),
          })),
        }))
        // 検索中は、当たった人がいるまとまりだけを残す（同じまとまりの人は一緒に残る）
        .filter((section) => !searching || section.people.some((person) => person.isHit));
      const count = sections
        .flatMap((section) => section.people)
        .filter((person) => !searching || person.isHit).length;
      return { ...group, sections, count };
    })
    .filter((group) => group.sections.length > 0);

  return {
    groups: shown,
    searching,
    isActive,
    count: shown.reduce((sum, group) => sum + group.count, 0),
  };
}
