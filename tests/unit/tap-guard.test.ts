import { describe, expect, it } from 'vitest';
import { createTapGuard } from '../../src/lib/tap-guard';

describe('createTapGuard', () => {

   it('rejects a second tap inside the interval and accepts one after it', () => {
      let time = 1000;
      const guard = createTapGuard(() => 300, () => time);
      const first = guard();
      time = 1200;
      const bounce = guard();
      time = 1301;
      const next = guard();
      expect([first, bounce, next]).toEqual([true, false, true]);
   });

   it('accepts every tap when the interval is 0', () => {
      const guard = createTapGuard(() => 0, () => 5);
      expect([guard(), guard()]).toEqual([true, true]);
   });

});
