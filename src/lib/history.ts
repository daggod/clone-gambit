import type { Actor, GameResult } from './game';
import type { Verdict } from './analysis';
import type { Color } from './style';

/** One move of a saved game. */
export interface SavedMove {
  san: string;
  color: Color;
  actor: Actor;
  verdict?: Verdict | 'unavailable';
}

/** A game saved in this browser so the player can watch it again. */
export interface SavedGame {
  id: string;
  startedAt: number;
  updatedAt: number;
  playerColor: Color;
  moves: SavedMove[];
  plies: number;
  result: GameResult | null;
  opening: { eco: string; name: string } | null;
  /** Your accuracy in this game, or null when no move was graded. */
  accuracy: number | null;
  finished: boolean;
}

const STORAGE_KEY = 'clone-gambit-history-v1';
const MAX_GAMES = 40;

function isSavedMove(value: unknown): value is SavedMove {
  if (!value || typeof value !== 'object') return false;
  const move = value as Partial<SavedMove>;
  return (
    typeof move.san === 'string' &&
    (move.color === 'w' || move.color === 'b') &&
    (move.actor === 'you' || move.actor === 'ai')
  );
}

function isSavedGame(value: unknown): value is SavedGame {
  if (!value || typeof value !== 'object') return false;
  const game = value as Partial<SavedGame>;
  return (
    typeof game.id === 'string' &&
    (game.playerColor === 'w' || game.playerColor === 'b') &&
    Array.isArray(game.moves) &&
    game.moves.every(isSavedMove)
  );
}

/** Read the saved games, newest first. Bad or missing data gives an empty list. */
export function loadHistory(): SavedGame[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(isSavedGame)
      .map((game) => ({
        ...game,
        startedAt: Number(game.startedAt) || Date.now(),
        updatedAt: Number(game.updatedAt) || Date.now(),
        plies: game.moves.length,
        result: game.result ?? null,
        opening: game.opening ?? null,
        accuracy: typeof game.accuracy === 'number' ? game.accuracy : null,
        finished: Boolean(game.finished),
      }))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, MAX_GAMES);
  } catch {
    return [];
  }
}

export function saveHistory(games: SavedGame[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(games));
  } catch {
    // The app still works when storage is full or blocked.
  }
}

/** Add a game, or replace the saved copy with the same id. Newest stays first. */
export function upsertGame(games: SavedGame[], game: SavedGame): SavedGame[] {
  const next = [game, ...games.filter((item) => item.id !== game.id)]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_GAMES);
  return next;
}

export function removeGame(games: SavedGame[], id: string): SavedGame[] {
  return games.filter((game) => game.id !== id);
}

export function clearHistoryStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore blocked storage.
  }
}

export function formatGameDate(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleString(undefined, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

/** Final score as a result string: 1–0, 0–1 or ½–½. Null when unfinished. */
export function savedScore(game: SavedGame): string | null {
  if (!game.result) return null;
  if (!game.result.winner) return '½–½';
  return game.result.winner === 'w' ? '1–0' : '0–1';
}

/** Short result text from the player's point of view. */
export function savedOutcome(game: SavedGame): string {
  if (!game.result) return 'Unfinished';
  if (game.result.type === 'resign') {
    return game.result.winner === game.playerColor ? 'You win (resignation)' : 'You resigned';
  }
  if (!game.result.winner) return 'Draw';
  return game.result.winner === game.playerColor ? 'You win' : 'Doppelganger wins';
}
