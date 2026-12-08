export interface Violation {
  gate: string;
  item: string;
  rule: string;
  detail: string;
}

export { checkG1 } from './g1Zhuyin';
export { checkG3 } from './g3Copy';
export { checkG4Audio, checkMuteSilent, checkNoOverlap } from './g4Audio';
export { checkG5 } from './g5Reward';
