import { describe, expect, it } from 'vitest';
import { PHASES } from './types';

describe('domain contracts', () => {
  it('defines the eight ordered phases', () => {
    expect(PHASES).toEqual(['lobby','intro','question1','question2','task','vote','reveal','settlement']);
  });
});
