import { Chess } from 'chess.js';

export type Color = 'w' | 'b';

export interface PositionMemory {
  moves: Record<string, number>;
  total: number;
}

export interface ColorStyle {
  games: number;
  moves: number;
  positions: Record<string, PositionMemory>;
  patterns: Record<string, number>;
  plyCounts: Record<string, number>;
  firstMoves: Record<string, number>;
  captures: number;
  checks: number;
  castles: number;
}

export interface Profile {
  version: 1;
  white: ColorStyle;
  black: ColorStyle;
}

export interface MoveSample {
  color: Color;
  fenBefore: string;
  san: string;
  to: string;
  piece: string;
  captured?: string;
  flags: string;
  ply: number;
}

export interface StyleStats {
  games: number;
  moves: number;
  positions: number;
  captureRate: number;
  checkRate: number;
  castleRate: number;
  topFirstMoves: { san: string; count: number; share: number }[];
}

export interface ImportResult {
  games: number;
  moves: number;
  failed: number;
  errors: string[];
}

const STORAGE_KEY = 'clone-gambit-profile-v1';
const OPENING_PLY_LIMIT = 16;

export function createEmptyStyle(): ColorStyle {
  return {
    games: 0,
    moves: 0,
    positions: {},
    patterns: {},
    plyCounts: {},
    firstMoves: {},
    captures: 0,
    checks: 0,
    castles: 0,
  };
}

export function createEmptyProfile(): Profile {
  return { version: 1, white: createEmptyStyle(), black: createEmptyStyle() };
}

export function colorKey(color: Color): 'white' | 'black' {
  return color === 'w' ? 'white' : 'black';
}

export function styleForColor(profile: Profile, color: Color): ColorStyle {
  return profile[colorKey(color)];
}

/** Board, turn, castling and en-passant squares identify a position. */
export function positionKey(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ');
}

export function openingPatternKey(ply: number, piece: string, to: string): string {
  return `${ply}|${piece}|${to}`;
}

export function recordGameStarted(style: ColorStyle): void {
  style.games += 1;
}

function firstPlyFor(color: Color): number {
  return color === 'w' ? 0 : 1;
}

function sampleTraits(sample: MoveSample) {
  return {
    capture: Boolean(sample.captured) || sample.flags.includes('e'),
    check: sample.san.includes('+') || sample.san.includes('#'),
    castle: sample.flags.includes('k') || sample.flags.includes('q'),
  };
}

function changeCount(map: Record<string, number>, key: string, delta: 1 | -1): void {
  const next = (map[key] ?? 0) + delta;
  if (next > 0) map[key] = next;
  else delete map[key];
}

export function recordSample(style: ColorStyle, sample: MoveSample): void {
  style.moves += 1;

  const key = positionKey(sample.fenBefore);
  const memory = style.positions[key] ?? { moves: {}, total: 0 };
  changeCount(memory.moves, sample.san, 1);
  memory.total += 1;
  style.positions[key] = memory;

  if (sample.ply <= OPENING_PLY_LIMIT) {
    changeCount(style.patterns, openingPatternKey(sample.ply, sample.piece, sample.to), 1);
    changeCount(style.plyCounts, String(sample.ply), 1);
  }

  if (sample.ply === firstPlyFor(sample.color)) {
    changeCount(style.firstMoves, sample.san, 1);
  }

  const traits = sampleTraits(sample);
  if (traits.capture) style.captures += 1;
  if (traits.check) style.checks += 1;
  if (traits.castle) style.castles += 1;
}

/** Remove a learned sample again, for example when the player takes a move back. */
export function forgetSample(style: ColorStyle, sample: MoveSample): void {
  style.moves = Math.max(0, style.moves - 1);

  const key = positionKey(sample.fenBefore);
  const memory = style.positions[key];
  if (memory) {
    changeCount(memory.moves, sample.san, -1);
    memory.total = Math.max(0, memory.total - 1);
    if (memory.total === 0) delete style.positions[key];
  }

  if (sample.ply <= OPENING_PLY_LIMIT) {
    changeCount(style.patterns, openingPatternKey(sample.ply, sample.piece, sample.to), -1);
    changeCount(style.plyCounts, String(sample.ply), -1);
  }

  if (sample.ply === firstPlyFor(sample.color)) {
    changeCount(style.firstMoves, sample.san, -1);
  }

  const traits = sampleTraits(sample);
  if (traits.capture) style.captures = Math.max(0, style.captures - 1);
  if (traits.check) style.checks = Math.max(0, style.checks - 1);
  if (traits.castle) style.castles = Math.max(0, style.castles - 1);
}

export function getStyleStats(style: ColorStyle): StyleStats {
  const games = style.games;
  const moves = style.moves;
  const totalFirst = Object.values(style.firstMoves).reduce((sum, count) => sum + count, 0);
  const topFirstMoves = Object.entries(style.firstMoves)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([san, count]) => ({
      san,
      count,
      share: totalFirst > 0 ? count / totalFirst : 0,
    }));

  return {
    games,
    moves,
    positions: Object.keys(style.positions).length,
    captureRate: moves > 0 ? style.captures / moves : 0,
    checkRate: moves > 0 ? style.checks / moves : 0,
    castleRate: games > 0 ? Math.min(1, style.castles / games) : 0,
    topFirstMoves,
  };
}

function mergeStyle(input: Partial<ColorStyle> | undefined): ColorStyle {
  const base = createEmptyStyle();
  if (!input) return base;
  return {
    ...base,
    ...input,
    positions: input.positions ?? {},
    patterns: input.patterns ?? {},
    plyCounts: input.plyCounts ?? {},
    firstMoves: input.firstMoves ?? {},
  };
}

export function normalizeProfile(input: Partial<Profile> | null | undefined): Profile {
  return {
    version: 1,
    white: mergeStyle(input?.white),
    black: mergeStyle(input?.black),
  };
}

export function loadProfile(): Profile {
  if (typeof window === 'undefined') return createEmptyProfile();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyProfile();
    return normalizeProfile(JSON.parse(raw) as Partial<Profile>);
  } catch {
    return createEmptyProfile();
  }
}

export function saveProfile(profile: Profile): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // The app still works when storage is full or blocked.
  }
}

export function clearSavedProfile(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore blocked storage.
  }
}

/**
 * Import one or more PGN games and learn every move, split by color.
 * Games without an [Event] header are treated as a single game.
 */
export function importPgn(profile: Profile, rawPgn: string): ImportResult {
  const text = rawPgn.replace(/^\uFEFF/, '').trim();
  const result: ImportResult = { games: 0, moves: 0, failed: 0, errors: [] };
  if (!text) {
    result.failed = 1;
    result.errors.push('Paste at least one PGN game first.');
    return result;
  }

  const firstEvent = text.search(/\[\s*Event\s+"/i);
  const chunks = (firstEvent >= 0 ? text.slice(firstEvent) : text)
    .split(/(?=\[\s*Event\s+")/i)
    .map((chunk) => chunk.trim())
    .filter(Boolean);

  for (const chunk of chunks) {
    try {
      const loaded = new Chess();
      loaded.loadPgn(chunk);
      const headers = loaded.header();
      const replay = new Chess(headers.FEN || undefined);
      const history = loaded.history({ verbose: true });
      if (history.length === 0) throw new Error('The game has no moves.');

      const colorsSeen = new Set<Color>();
      for (const gameMove of history) {
        const fenBefore = replay.fen();
        const turn = replay.turn();
        const moveNumber = Number(fenBefore.split(' ')[5]) || 1;
        const applied = replay.move(gameMove.san);
        recordSample(styleForColor(profile, applied.color), {
          color: applied.color,
          fenBefore,
          san: applied.san,
          to: applied.to,
          piece: applied.piece,
          captured: applied.captured,
          flags: applied.flags,
          ply: (moveNumber - 1) * 2 + (turn === 'w' ? 0 : 1),
        });
        colorsSeen.add(applied.color);
      }

      colorsSeen.forEach((color) => recordGameStarted(styleForColor(profile, color)));
      result.games += 1;
      result.moves += history.length;
    } catch (error) {
      result.failed += 1;
      const message = error instanceof Error ? error.message : 'Unknown PGN error.';
      result.errors.push(message);
    }
  }

  return result;
}
