export function capsulePlan(stages, seed, contents) {
  let word = seed >>> 0 || 1;
  function random() {
    word ^= word << 13;
    word ^= word >>> 17;
    word ^= word << 5;
    return (word >>> 0) / 4294967296;
  }
  let bag = [];
  function next() {
    if (!bag.length) {
      bag = Array.from(contents);
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
    }
    return bag.pop();
  }
  return stages.map(stage => Array.from(stage.rows.join(''), cell =>
    cell === 'c' ? next() : cell === 'j' ? 'J' : cell === 'w' ? 'W' : null));
}
