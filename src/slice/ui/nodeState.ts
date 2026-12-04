import { SLICE_MAP, sliceEncounter } from '../run/map';
import type { SliceRun } from '../run/run';
import { STRINGS } from './strings';

export type NodeKind = 'fight' | 'rest' | 'boss';
export type NodeState = 'done' | 'current' | 'next' | 'locked' | 'skipped';
export interface MapNodeView {
  id: string;
  kind: NodeKind;
  column: number;
  state: NodeState;
  /** Shipped encounter or boss name; the rest stop has no name of its own. */
  name: string | null;
}

/** The only run fields the map reads. A plain JSON SliceRun works. */
export type MapRunView = Pick<SliceRun, 'phase' | 'step' | 'encounter' | 'ending'> & { branchTaken?: string | null };

/**
 * Derive every map node's state from the slice run alone (AC5):
 * - column < step: done, except a fork node the child did not take (see
 *   branchTaken) which is skipped. Old saves may omit branchTaken; then a passed
 *   fork column stays done, because the branch cannot be recovered.
 * - column > step: locked.
 * - column == step: next while phase is 'map'; while fighting, at a reward, or
 *   resting, the node in play (run.encounter, or the rest node) is current and its
 *   siblings are locked; at 'end' a win marks it done (skipped fork node stays
 *   skipped) and a faint marks the fight current. Before startRun ('title')
 *   nothing is pickable, so it is locked.
 */
export function deriveMapNodes(run: MapRunView): MapNodeView[] {
  return SLICE_MAP.flatMap((column, index) => column.map((node): MapNodeView => {
    const kind = node.kind as NodeKind;
    return {
      id: node.id,
      kind,
      column: index,
      state: nodeState(run, index, node.id, kind),
      name: kind === 'rest' ? null : (sliceEncounter(node.id)?.name ?? node.id),
    };
  }));
}

function skippedIfUntaken(run: MapRunView, column: number, id: string): NodeState {
  const siblings = SLICE_MAP[column] ?? [];
  const taken = run.branchTaken ?? null;
  if (siblings.length > 1 && taken && siblings.some((node) => node.id === taken)) {
    return taken === id ? 'done' : 'skipped';
  }
  return 'done';
}

function nodeState(run: MapRunView, column: number, id: string, kind: NodeKind): NodeState {
  if (column < run.step) return skippedIfUntaken(run, column, id);
  if (column > run.step) return 'locked';
  switch (run.phase) {
    case 'map': return 'next';
    case 'fight':
    case 'reward': return run.encounter === id ? 'current' : 'locked';
    case 'rest': return kind === 'rest' ? 'current' : 'locked';
    case 'end':
      if (run.ending === 'win') return skippedIfUntaken(run, column, id);
      return run.encounter === id ? 'current' : 'locked';
    default: return 'locked';
  }
}

/** A saved run can be continued unless it has ended. */
export function canContinue(run: Pick<SliceRun, 'phase'> | null): boolean {
  return !!run && run.phase !== 'end';
}

export const KIND_WORD: Record<NodeKind, string> = {
  fight: STRINGS.kindFight,
  rest: STRINGS.kindRest,
  boss: STRINGS.kindBoss,
};
export const STATE_WORD: Record<NodeState, string> = {
  done: STRINGS.stateDone,
  current: STRINGS.stateCurrent,
  next: STRINGS.stateNext,
  locked: STRINGS.stateLocked,
  skipped: STRINGS.stateSkipped,
};

/** Accessible name: the visible kind, name and state words in reading order. */
export function nodeLabel(node: MapNodeView): string {
  return `${KIND_WORD[node.kind]}${node.name ? ` ${node.name}` : ''}，${STATE_WORD[node.state]}`;
}
