import {
  buildParticipantsView,
  type ParticipantsView,
  type ParticipantsViewInput,
} from '@/usecases/build-participants-view';

/**
 * `/participants` を開いたときに「どの画面を出すか」を決める。
 * 読み込みを引数で受け取るのは、分岐を Vitest で確かめるため（`load-bracket-page.ts` と同じ）。
 */
export type LoadParticipantsPageDeps = {
  /** `src/db/competition.ts` の同名関数。 */
  findCurrentCompetition: () => Promise<{ id: string } | null>;
  /** `src/db/participants.ts` の同名関数。 */
  findParticipantsData: (competitionId: string) => Promise<ParticipantsViewInput>;
};

export type ParticipantsPageState =
  | { kind: 'ready'; view: ParticipantsView }
  | { kind: 'not-found' }
  | { kind: 'connection-error'; message: string };

export async function loadParticipantsPage(
  deps: LoadParticipantsPageDeps
): Promise<ParticipantsPageState> {
  try {
    const competition = await deps.findCurrentCompetition();
    if (!competition) return { kind: 'not-found' };

    const data = await deps.findParticipantsData(competition.id);
    return { kind: 'ready', view: buildParticipantsView(data) };
  } catch (error) {
    return {
      kind: 'connection-error',
      message: error instanceof Error ? error.message : String(error),
    };
  }
}
