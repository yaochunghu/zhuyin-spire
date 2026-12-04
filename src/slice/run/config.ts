/** Slice-only proposed values and lineup. Shipped game data remains unchanged. */
const boss = {
  primary: { enemyId: 'boss1', hp: 42 },
  fallback: { enemyId: 'eliteBee', hp: 25 },
  useFallbackBoss: false,
};

export const SLICE_CONFIG = {
  // Mirrors HERO_MAX_HP in data/balance.ts.
  heroMaxHp: 40,
  // Mirrors REST_HEAL_FRACTION in data/balance.ts.
  restHealFraction: 0.4,
  lineup: {
    firstFight: 'slimePair',
    fork: ['swarmFodder', 'tankFodder'],
    thirdFight: 'slimeTriple',
    rest: 'rest',
    boss: 'boss',
  },
  boss,
  // Mirrors the shipped maxHp for each normal enemy and boss summon.
  enemyHp: {
    slimeWeak: 10,
    bat: 12,
    rock: 17,
    [boss.primary.enemyId]: boss.primary.hp,
    [boss.fallback.enemyId]: boss.fallback.hp,
  } as Record<string, number>,
  rewards: {
    offerSize: 3,
    maxUnseen: 1,
    cardPool: ['bo', 'mo', 'po', 'he', 'ge', 'ke', 'te', 'le'] as readonly string[],
  },
  relics: ['tuningFork'] as readonly string[],
  faintText: '休息一下',
};

export type SliceBossConfig = typeof SLICE_CONFIG.boss;

export function selectedSliceBoss(boss: SliceBossConfig = SLICE_CONFIG.boss) {
  return boss.useFallbackBoss ? boss.fallback : boss.primary;
}
