export const EPS = 1e-8;
export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const rad = Math.PI / 180;
export function direction(deg) { return {dx: Math.sin(deg * rad), dy: -Math.cos(deg * rad)}; }
export function returnAngle(u, vx, cfg) {
  return clamp(cfg.angle * clamp(u, -1, 1) + cfg.steer * clamp(vx / cfg.paddleSpeed, -1, 1), -cfg.maxAngle, cfg.maxAngle);
}

// Earliest entry of a moving circle into the rounded rectangle around a solid.
export function sweepCircle(x, y, vx, vy, r, box, limit, upperOnly = false) {
  let best = null;
  const {x: l, y: t, w, h} = box, right = l + w, bottom = t + h;
  function consider(time, nx, ny) {
    if (time < -EPS || time > limit + EPS || vx * nx + vy * ny >= -EPS) return;
    if (upperOnly && (ny >= -EPS || vy <= 0)) return;
    if (!best || time < best.t) best = {t: Math.max(0, time), nx, ny};
  }
  const closestX = clamp(x, l, right), closestY = clamp(y, t, bottom);
  const ox = x - closestX, oy = y - closestY, dist = Math.hypot(ox, oy);
  if (dist > EPS && dist < r - EPS) consider(0, ox / dist, oy / dist);
  if (Math.abs(vy) > EPS) {
    for (const [edge, sign] of [[t, -1], [bottom, 1]]) {
      const time = (edge + sign * r - y) / vy, cross = x + vx * time;
      if (cross >= l - EPS && cross <= right + EPS) consider(time, 0, sign);
    }
  }
  if (!upperOnly && Math.abs(vx) > EPS) {
    for (const [edge, sign] of [[l, -1], [right, 1]]) {
      const time = (edge + sign * r - x) / vx, cross = y + vy * time;
      if (cross >= t - EPS && cross <= bottom + EPS) consider(time, sign, 0);
    }
  }
  const a = vx * vx + vy * vy;
  if (a < EPS || r <= 0) return best;
  for (const [cx, sx] of [[l, -1], [right, 1]]) {
    for (const [cy, sy] of [[t, -1], [bottom, 1]]) {
      const ax = x - cx, ay = y - cy;
      const b = ax * vx + ay * vy, d = b * b - a * (ax * ax + ay * ay - r * r);
      if (d < 0) continue;
      const time = (-b - Math.sqrt(d)) / a;
      const nx = (ax + time * vx) / r, ny = (ay + time * vy) / r;
      if (nx * sx >= -EPS && ny * sy >= -EPS) consider(time, nx, ny);
    }
  }
  return best;
}

export function ballContact(s, ball, timeLeft, paddleVX, factor) {
  const c = s.cfg, r = c.radius, vx = ball.dx * ball.speed * factor, vy = ball.dy * ball.speed * factor;
  let first = Infinity, contacts = [];
  function add(t, type, nx, ny, brick = null) {
    if (t < -EPS || t > timeLeft + EPS || t > first + EPS) return;
    if (t < first - EPS) { first = Math.max(0, t); contacts = []; }
    contacts.push({type, nx, ny, brick});
  }
  if (vx < -EPS) add((r - ball.x) / vx, 'wall', 1, 0);
  if (vx > EPS) add((c.width - r - ball.x) / vx, 'wall', -1, 0);
  if (vy < -EPS) add((r - ball.y) / vy, 'wall', 0, 1);
  if (vy > EPS) {
    add((c.height + r - ball.y) / vy, 'loss', 0, 0);
    const pad = {x:s.paddle.x-s.paddle.w/2,y:c.paddleY,w:s.paddle.w,h:c.paddleHeight};
    const hit = sweepCircle(ball.x,ball.y,vx-paddleVX,vy,r,pad,timeLeft,true);
    if (hit) add(hit.t,'paddle',hit.nx,hit.ny);
  }
  const ex = ball.x + vx * timeLeft, ey = ball.y + vy * timeLeft;
  const minX = Math.min(ex,ball.x)-r, maxX = Math.max(ex,ball.x)+r;
  const minY = Math.min(ey,ball.y)-r, maxY = Math.max(ey,ball.y)+r;
  for (const brick of s.bricks) {
    if (!brick.hp || brick.x > maxX || brick.y > maxY || brick.x+brick.w < minX || brick.y+brick.h < minY) continue;
    const hit = sweepCircle(ball.x,ball.y,vx,vy,r,brick,timeLeft);
    if (hit) add(hit.t,'brick',hit.nx,hit.ny,brick);
  }
  return contacts.length ? {t:first,contacts} : null;
}
