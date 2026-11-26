import { describe, expect, it } from 'vitest';
import { isMenuBlocked } from '../../src/lib/context-menu';

/** A stand-in element: `closest` matches only when the element is inside a field. */
function makeElement(isInField: boolean): Pick<Element, 'closest'> {
   return { closest: () => (isInField ? ({} as Element) : null) } as Pick<Element, 'closest'>;
}

describe('isMenuBlocked', () => {

   it('blocks the menu on a tile', () => {
      expect(isMenuBlocked(makeElement(false) as unknown as EventTarget)).toBe(true);
   });

   it('keeps the menu in a text field, so a touch user can paste', () => {
      expect(isMenuBlocked(makeElement(true) as unknown as EventTarget)).toBe(false);
   });

   it('blocks the menu when the target is not an element', () => {
      expect(isMenuBlocked(null)).toBe(true);
      expect(isMenuBlocked({} as EventTarget)).toBe(true);
   });

});
