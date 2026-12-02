// The walkable campus: where things are, what is solid, where the doors are, and how the
// character moves. Pure TypeScript with no drawing, so a later 3D view can reuse it as is.
// World units are screen pixels at 1x zoom.

import type { GameState } from '../engine/types';
import type { Tab } from '../ui/tabs';

export const WORLD = { w: 900, h: 1320 };
export const SPAWN = { x: 450, y: 790 };
export const PLAYER_RADIUS = 11;
export const WALK_SPEED = 170; // units per second

export interface Box { x: number; y: number; w: number; h: number }
export interface Door { tab: Tab; name: string; x: number; y: number }
export interface Building { tab: Tab; name: string; box: Box; door: Door }

/** Factory footprint grows with each factory upgrade, up to the edge of the main road. */
export function factoryWidth(s: GameState) {
  return Math.min(370, 250 + s.factoryLevel * 15);
}

export function buildings(s: GameState): Building[] {
  const fw = factoryWidth(s);
  return [
    { tab: 'track', name: 'Race track', box: { x: 50, y: 40, w: 800, h: 380 }, door: { tab: 'track', name: 'Race track', x: 450, y: 462 } },
    { tab: 'marketing', name: 'Marketing', box: { x: 70, y: 520, w: 270, h: 180 }, door: { tab: 'marketing', name: 'Marketing', x: 205, y: 728 } },
    { tab: 'lab', name: 'Research lab', box: { x: 560, y: 500, w: 290, h: 200 }, door: { tab: 'lab', name: 'Research lab', x: 695, y: 728 } },
    { tab: 'factory', name: 'Factory', box: { x: 40, y: 880, w: fw, h: 210 }, door: { tab: 'factory', name: 'Factory', x: 40 + 70, y: 1118 } },
    { tab: 'hq', name: 'Company HQ', box: { x: 600, y: 880, w: 220, h: 210 }, door: { tab: 'hq', name: 'Company HQ', x: 710, y: 1118 } },
  ];
}

/** Solid areas the character cannot walk through: buildings, the track fence, ponds. */
export function solids(s: GameState): Box[] {
  return [
    ...buildings(s).map((b) => b.box),
    { x: 0, y: 0, w: WORLD.w, h: 22 }, // perimeter wall at the top
  ];
}

export interface Poi { id: string; x: number; y: number; label: string; kind: 'board' | 'person' }

/** People and signs to bump into. Their lines come from the game state. */
export function pointsOfInterest(): Poi[] {
  return [
    { id: 'news', x: 860, y: 1132, label: 'News board', kind: 'board' },
    { id: 'mechanic', x: 540, y: 470, label: 'Chief mechanic', kind: 'person' },
    { id: 'foreman', x: 230, y: 1140, label: 'Factory foreman', kind: 'person' },
    { id: 'scientist', x: 820, y: 742, label: 'Head of research', kind: 'person' },
    { id: 'marketer', x: 90, y: 745, label: 'Marketing director', kind: 'person' },
  ];
}

export const DOOR_RANGE = 44;
export const TALK_RANGE = 70;

const hits = (x: number, y: number, r: number, b: Box) =>
  x + r > b.x && x - r < b.x + b.w && y + r > b.y && y - r < b.y + b.h;

export function blocked(x: number, y: number, boxes: Box[], r = PLAYER_RADIUS) {
  if (x - r < 0 || y - r < 0 || x + r > WORLD.w || y + r > WORLD.h) return true;
  return boxes.some((b) => hits(x, y, r, b));
}

/** Move by (dx, dy), sliding along walls instead of stopping dead. */
export function step(pos: { x: number; y: number }, dx: number, dy: number, boxes: Box[]) {
  let { x, y } = pos;
  if (!blocked(x + dx, y, boxes)) x += dx;
  if (!blocked(x, y + dy, boxes)) y += dy;
  return { x, y, moved: x !== pos.x || y !== pos.y };
}

export function nearest<T extends { x: number; y: number }>(pos: { x: number; y: number }, items: T[], range: number): T | null {
  let best: T | null = null;
  let bestD = range;
  for (const it of items) {
    const d = Math.hypot(it.x - pos.x, it.y - pos.y);
    if (d <= bestD) { best = it; bestD = d; }
  }
  return best;
}

/** Where the camera's top-left corner sits so the character stays centred, clamped to the world. */
export function cameraFor(pos: { x: number; y: number }, view: { w: number; h: number }) {
  const cx = Math.max(0, Math.min(WORLD.w - view.w, pos.x - view.w / 2));
  const cy = Math.max(0, Math.min(WORLD.h - view.h, pos.y - view.h / 2));
  return { x: view.w >= WORLD.w ? (view.w - WORLD.w) / -2 : cx, y: view.h >= WORLD.h ? (view.h - WORLD.h) / -2 : cy };
}

/** True when a straight walk from a to b hits nothing (checked every few units). */
function clearLine(a: { x: number; y: number }, b: { x: number; y: number }, boxes: Box[]) {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const n = Math.ceil(d / 6);
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    if (blocked(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, boxes)) return false;
  }
  return true;
}

/**
 * Route from `from` to `to` around buildings: breadth-first search on a grid over the
 * collision map, then shortened to the fewest straight legs. Returns waypoints, or null
 * if the spot can't be reached.
 */
export function findPath(from: { x: number; y: number }, to: { x: number; y: number }, boxes: Box[]): { x: number; y: number }[] | null {
  if (clearLine(from, to, boxes)) return [to];
  const G = 10;
  const cols = Math.ceil(WORLD.w / G);
  const rows = Math.ceil(WORLD.h / G);
  const cell = (p: { x: number; y: number }) => Math.min(rows - 1, Math.max(0, Math.floor(p.y / G))) * cols + Math.min(cols - 1, Math.max(0, Math.floor(p.x / G)));
  const centre = (i: number) => ({ x: (i % cols) * G + G / 2, y: Math.floor(i / cols) * G + G / 2 });
  const free = (i: number) => !blocked(centre(i).x, centre(i).y, boxes);
  const start = cell(from);
  let goal = cell(to);
  if (!free(goal)) {
    // aim for the nearest walkable cell to the tapped spot
    let best = -1; let bestD = Infinity;
    for (let r = 1; r < 12 && best < 0; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const cx = (goal % cols) + dx; const cy = Math.floor(goal / cols) + dy;
        if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) continue;
        const j = cy * cols + cx;
        const d = dx * dx + dy * dy;
        if (d < bestD && free(j)) { best = j; bestD = d; }
      }
    }
    if (best < 0) return null;
    goal = best;
  }
  const prev = new Int32Array(cols * rows).fill(-1);
  prev[start] = start;
  const queue = [start];
  for (let qi = 0; qi < queue.length; qi++) {
    const i = queue[qi];
    if (i === goal) break;
    const cx = i % cols; const cy = Math.floor(i / cols);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const nx = cx + dx; const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const j = ny * cols + nx;
      if (prev[j] !== -1 || !free(j)) continue;
      prev[j] = i;
      queue.push(j);
    }
  }
  if (prev[goal] === -1) return null;
  const cells: { x: number; y: number }[] = [];
  for (let i = goal; i !== start; i = prev[i]) cells.unshift(centre(i));
  const end = free(cell(to)) ? to : cells[cells.length - 1];
  cells[cells.length - 1] = end;
  // keep only the turning points that are needed
  const out: { x: number; y: number }[] = [];
  let anchor = from;
  for (let k = 0; k < cells.length; k++) {
    const next = cells[k + 1];
    if (!next || !clearLine(anchor, next, boxes)) { out.push(cells[k]); anchor = cells[k]; }
  }
  return out;
}

/** Tapping a building means "take me to its door". */
export function tapTarget(p: { x: number; y: number }, s: GameState) {
  const b = buildings(s).find((x) => p.x >= x.box.x && p.x <= x.box.x + x.box.w && p.y >= x.box.y && p.y <= x.box.y + x.box.h);
  return b ? { x: b.door.x, y: b.door.y } : p;
}
