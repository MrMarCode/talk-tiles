/** Fields where the menu stays: a long press there is how a touch user pastes the API key. */
const EDITABLE_SELECTOR = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]';

/**
 * True when the browser menu must not open. On a Windows touch screen a touch
 * and hold fires `contextmenu`, which covers the board in the middle of a tap.
 *
 * @param EventTarget | null target - the event target
 * @return boolean - false only for text fields
 */
export function isMenuBlocked(target: EventTarget | null): boolean {
   const element = target as Partial<Pick<Element, 'closest'>> | null;
   if (typeof element?.closest !== 'function') {
      return true;
   }
   return element.closest(EDITABLE_SELECTOR) === null;
}

export function blockContextMenu(root: Pick<Document, 'addEventListener'> = document): void {
   root.addEventListener('contextmenu', (event) => {
      if (isMenuBlocked(event.target)) {
         event.preventDefault();
      }
   });
}
