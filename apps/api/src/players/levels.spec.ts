import { describe, expect, it } from 'vitest';
import { DEFAULT_LEVEL_WINS, levelCriteria, levelForWins, winsSource } from './levels.js';

describe('levelForWins', () => {
  it('todos empiezan como Principiante y suben al alcanzar cada umbral de victorias', () => {
    expect(levelForWins(0)).toBe('BEGINNER');
    expect(levelForWins(9)).toBe('BEGINNER');
    expect(levelForWins(10)).toBe('INTERMEDIATE');
    expect(levelForWins(25)).toBe('ADVANCED');
    expect(levelForWins(49)).toBe('ADVANCED');
    expect(levelForWins(50)).toBe('EXPERT');
    expect(levelForWins(100)).toBe('PROFESSIONAL');
    expect(levelForWins(1000)).toBe('PROFESSIONAL');
  });

  it('usa los umbrales configurados', () => {
    const t = { INTERMEDIATE: 2, ADVANCED: 4, EXPERT: 6, PROFESSIONAL: 8 };
    expect(levelForWins(3, t)).toBe('INTERMEDIATE');
    expect(levelForWins(8, t)).toBe('PROFESSIONAL');
  });
});

describe('textos y criterios', () => {
  it('describe las victorias en lenguaje claro', () => {
    expect(winsSource(0)).toBe('0 victorias oficiales');
    expect(winsSource(1)).toBe('1 victoria oficial');
    expect(winsSource(12)).toBe('12 victorias oficiales');
  });

  it('lista los niveles de menor a mayor', () => {
    expect(levelCriteria(DEFAULT_LEVEL_WINS).map((c) => c.wins)).toEqual([0, 10, 25, 50, 100]);
  });
});
