/**
 * Returns a check that accepts the first tap and rejects any tap within
 * `intervalMs` of the last accepted one. One shaky press can fire several
 * clicks; without this, one tap could add the same word twice.
 *
 * @param () => number intervalMs - reads the current interval, so a settings change applies at once
 * @param () => number now - clock, injectable for tests (default performance.now)
 * @return () => boolean - true when the tap should run
 */
export function createTapGuard(intervalMs: () => number, now: () => number = () => performance.now()): () => boolean {
   let lastAccepted = Number.NEGATIVE_INFINITY;
   return () => {
      const time = now();
      if ((time - lastAccepted) < intervalMs()) {
         return false;
      }
      lastAccepted = time;
      return true;
   };
}
