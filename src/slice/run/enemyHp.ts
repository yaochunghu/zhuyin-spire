import { ENEMIES } from '../../data/enemies';
import { syncPrimaryEnemy, type CombatState } from '../../game/combat';
import { SLICE_CONFIG } from './config';

/** Override newly spawned, untouched enemies only; retain shipped HP for missing entries. */
export function applyEnemyHp(
  combat: CombatState,
  existingIds: ReadonlySet<string>,
  enemyHp: Readonly<Record<string, number>> = SLICE_CONFIG.enemyHp,
): void {
  let changed = false;
  for (const enemy of combat.enemies) {
    const shipped = ENEMIES[enemy.defId];
    const hp = enemyHp[enemy.defId];
    if (!existingIds.has(enemy.id) && shipped && hp !== undefined && enemy.maxHp === shipped.maxHp) {
      if (enemy.maxHp !== hp || enemy.hp !== hp) changed = true;
      enemy.maxHp = hp;
      enemy.hp = hp;
    }
  }
  if (changed) syncPrimaryEnemy(combat);
}

