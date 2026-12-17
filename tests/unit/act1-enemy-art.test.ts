import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import hashes from './act1-enemy-hashes.json';
import partAHashes from './parta-art-hashes.json';
import { resolveArt } from '../../src/ui/artLookup';
import { act1EnemySvg } from '../../src/ui/codeArt';

const dir = 'src/assets/art/code/enemies/act1';
const poses = ['idle', 'hurt', 'defeated'] as const;
const themes = ['light', 'dark'] as const;

describe('Act 1 enemy code art', () => {
  it('ships the exact manifest files with semantic roles and no scripts', () => {
    const prefix = dir + '/';
    const partAFiles = Object.keys(partAHashes).filter((path) => path.startsWith(prefix)).map((path) => path.slice(prefix.length));
    expect(readdirSync(dir).sort()).toEqual([...Object.keys(hashes), ...partAFiles].sort());
    expect(Object.keys(hashes)).toHaveLength(66);
    for (const [file, hash] of Object.entries(hashes)) {
      const bytes = readFileSync(`${dir}/${file}`);
      expect(createHash('sha256').update(bytes).digest('hex'), file).toBe(hash);
      expect(bytes.toString(), file).not.toMatch(/<script\b/i);
      expect(bytes.toString(), file).toMatch(/data-(?:fill|stroke)-role=/);
    }
  });

  it('selects each enemy, pose and theme and keeps the default fallback', () => {
    const ids = [...new Set(Object.keys(hashes).map((file) => file.split('_')[0]!))];
    expect(ids).toHaveLength(11);
    for (const id of ids) {
      const ref = { kind: 'enemy', id } as const;
      expect(resolveArt(ref, 'shipped', { policy: 'code' })).toEqual({ source: 'svg', recipe: `enemy.act1.${id}` });
      expect(resolveArt(ref, 'shipped', { policy: 'default' }).source).not.toBe('svg');
      for (const pose of poses) for (const theme of themes) {
        expect(act1EnemySvg(id, pose, theme)).toBe(readFileSync(`${dir}/${id}_${pose}_${theme}.svg`, 'utf8'));
      }
    }
  });

  it('falls back to idle for a missing pose', () => {
    const files = { '../assets/art/code/enemies/act1/ember_idle_dark.svg': 'idle' };
    expect(act1EnemySvg('ember', 'hurt', 'dark', files)).toBe('idle');
    expect(act1EnemySvg('ember', 'hurt', 'light', files)).toBeUndefined();
  });
});
