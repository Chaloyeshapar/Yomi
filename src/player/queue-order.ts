/** A play order over `length` items that begins with `current`. */
export function playOrder(length: number, current: number, shuffle: boolean, random = Math.random): number[] {
  const order = Array.from({ length }, (_, i) => i);
  if (!shuffle) return order;
  const rest = order.filter((i) => i !== current);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return [current, ...rest];
}

/** The neighbouring index in the play order, or null at an end when not wrapping. */
export function neighbour(order: number[], current: number, step: 1 | -1, wrap: boolean): number | null {
  const at = order.indexOf(current) + step;
  if (at >= 0 && at < order.length) return order[at];
  return wrap && order.length > 1 ? order[(at + order.length) % order.length] : null;
}
