import titleParts from './recipes/title.parts.json';
import nodeParts from './recipes/parts.json';
import { partsFrom } from './primitives';

/** VS-A08 title-mark parts and VS-A05 node/chip parts, registered together. */
export const TITLE_PARTS = partsFrom(titleParts as never);
export const ASSET_PARTS = partsFrom(nodeParts as never);
