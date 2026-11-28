// Text board printer (#23).
import { describe, expect, it } from 'vitest';
import fixture from '../fixtures/show-level.json';
import { loadLevel } from '../../src/engine/load';
import { renderLevel } from '../../src/gen/show';
import { DRAFT_CATALOGUE } from '../helpers/catalogue';

describe('show', () => {
  it('prints a level with low overhangs, its solution and each step', () => {
    const level = loadLevel(fixture);
    const text = renderLevel(level, DRAFT_CATALOGUE, { solve: true, steps: true });
    expect(text).toContain('_'); // the log end and jetty plank poke into the margin
    expect(text).not.toContain('INVALID');
    expect(text).toMatchSnapshot();
  });

  it('flags an invalid level instead of hiding it', () => {
    const level = loadLevel({
      ...fixture,
      pieces: fixture.pieces.map((p) => (p.type === 'log-end' ? { ...p, rot: 90 } : p)),
    });
    expect(renderLevel(level, DRAFT_CATALOGUE)).toContain('INVALID START_COLLISION');
  });
});
