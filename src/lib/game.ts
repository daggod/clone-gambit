import { Chess } from 'chess.js';
import type { Color } from './style';
import type { EngineScore } from './stockfish';
import type { Verdict } from './analysis';

export type Actor = 'you' | 'ai';
export type Phase = 'player' | 'ai' | 'review' | 'over';

export interface MoveRecord {
  id: number;
  moveNumber: number;
  color: Color;
  san: string;
  uci: string;
  actor: Actor;
  fenBefore: string;
  fenAfter: string;
  captured?: string;
  aiReason?: string;
  verdict?: Verdict | 'unavailable';
  loss?: number;
  accuracy?: number;
  reason?: string;
  bestSan?: string | null;
  evalAfter?: { score: EngineScore; turn: Color };
}

export type ResultType =
  | 'checkmate'
  | 'stalemate'
  | 'repetition'
  | 'fifty-move'
  | 'insufficient'
  | 'draw'
  | 'resign';

export interface GameResult {
  type: ResultType;
  winner: Color | null;
  detail: string;
}

export const PIECE_NAMES: Record<string, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

export const COLOR_NAME: Record<Color, string> = { w: 'White', b: 'Black' };

const CAPTURE_POINTS: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };

export function pieceSrc(color: Color, type: string): string {
  const base = import.meta.env.BASE_URL || '/';
  const prefix = base.endsWith('/') ? base : `${base}/`;
  return `${prefix}pieces/${color}${type.toUpperCase()}.svg`;
}

export function readOutcome(game: Chess): GameResult | null {
  if (!game.isGameOver()) return null;

  if (game.isCheckmate()) {
    return {
      type: 'checkmate',
      winner: game.turn() === 'w' ? 'b' : 'w',
      detail: 'Checkmate.',
    };
  }
  if (game.isStalemate()) {
    return { type: 'stalemate', winner: null, detail: 'Stalemate. No legal moves, and the king is not in check.' };
  }
  if (game.isInsufficientMaterial()) {
    return { type: 'insufficient', winner: null, detail: 'Draw by insufficient material.' };
  }
  if (game.isThreefoldRepetition()) {
    return { type: 'repetition', winner: null, detail: 'Draw by threefold repetition.' };
  }
  if (game.isDrawByFiftyMoves()) {
    return { type: 'fifty-move', winner: null, detail: 'Draw by the fifty-move rule.' };
  }
  return { type: 'draw', winner: null, detail: 'The game is drawn.' };
}

export function resultTitle(result: GameResult, playerColor: Color): string {
  if (!result.winner) return 'A hard-fought draw';
  return result.winner === playerColor ? 'You win' : 'Doppelgänger wins';
}

export function resultDetail(result: GameResult, playerColor: Color): string {
  if (result.type === 'resign') {
    return result.winner === playerColor ? 'Your opponent resigned.' : 'You resigned the game.';
  }
  if (result.type === 'checkmate') {
    return result.winner === playerColor
      ? 'Checkmate. You finished the game in style.'
      : 'Checkmate. Your clone found the finishing blow.';
  }
  return result.detail;
}

export function capturedBy(moves: MoveRecord[], actor: Actor): string[] {
  return moves
    .filter((move) => move.actor === actor && move.captured)
    .map((move) => move.captured as string);
}

export function capturedPoints(types: string[]): number {
  return types.reduce((sum, type) => sum + (CAPTURE_POINTS[type] ?? 0), 0);
}
