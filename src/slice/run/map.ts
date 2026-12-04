import { ENCOUNTERS } from '../../data/encounters';
import { ENEMIES } from '../../data/enemies';
import { selectedSliceBoss, SLICE_CONFIG } from './config';

export const SLICE_BOSS_ENEMY = selectedSliceBoss().enemyId;

const { lineup } = SLICE_CONFIG;
export const SLICE_MAP = [
  [{ id: lineup.firstFight, kind: 'fight', encounterId: lineup.firstFight }],
  lineup.fork.map((id) => ({ id, kind: 'fight', encounterId: id })),
  [{ id: lineup.thirdFight, kind: 'fight', encounterId: lineup.thirdFight }],
  [{ id: lineup.rest, kind: 'rest' }],
  [{ id: lineup.boss, kind: 'boss', enemyId: SLICE_BOSS_ENEMY }],
] as const;

/** Resolve labels and combatants from the shipped definitions. */
export function sliceEncounter(id: string): { name: string; enemyIds: string[] } | null {
  if (id === lineup.boss) {
    const boss = ENEMIES[SLICE_BOSS_ENEMY];
    return boss ? { name: boss.name, enemyIds: [boss.id] } : null;
  }
  const encounter = ENCOUNTERS[id];
  return encounter
    ? { name: encounter.label ?? encounter.id, enemyIds: [...encounter.enemyDefIds] }
    : null;
}
