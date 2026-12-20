import { Chess, type Move } from 'chess.js';
import {
  openingPatternKey,
  positionKey,
  type ColorStyle,
} from './style';

/**
 * A small, fast evaluator used only for the clone's "instinct".
 * Stockfish is kept separate and is used for move review.
 */
const PIECE_VALUE: Record<string, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

// Tables run from rank 8 (top) to rank 1 (bottom), from White's view.
const PAWN_TABLE = [
  0, 0, 0, 0, 0, 0, 0, 0,
  50, 50, 50, 50, 50, 50, 50, 50,
  10, 10, 20, 30, 30, 20, 10, 10,
  5, 5, 10, 25, 25, 10, 5, 5,
  0, 0, 0, 20, 20, 0, 0, 0,
  5, -5, -10, 0, 0, -10, -5, 5,
  5, 10, 10, -20, -20, 10, 10, 5,
  0, 0, 0, 0, 0, 0, 0, 0,
];

const KNIGHT_TABLE = [
  -50, -40, -30, -30, -30, -30, -40, -50,
  -40, -20, 0, 0, 0, 0, -20, -40,
  -30, 0, 10, 15, 15, 10, 0, -30,
  -30, 5, 15, 20, 20, 15, 5, -30,
  -30, 0, 15, 20, 20, 15, 0, -30,
  -30, 5, 10, 15, 15, 10, 5, -30,
  -40, -20, 0, 5, 5, 0, -20, -40,
  -50, -40, -30, -30, -30, -30, -40, -50,
];

const BISHOP_TABLE = [
  -20, -10, -10, -10, -10, -10, -10, -20,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -10, 0, 5, 10, 10, 5, 0, -10,
  -10, 5, 5, 10, 10, 5, 5, -10,
  -10, 0, 10, 10, 10, 10, 0, -10,
  -10, 10, 10, 10, 10, 10, 10, -10,
  -10, 5, 0, 0, 0, 0, 5, -10,
  -20, -10, -10, -10, -10, -10, -10, -20,
];

const ROOK_TABLE = [
  0, 0, 0, 0, 0, 0, 0, 0,
  5, 10, 10, 10, 10, 10, 10, 5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  0, 0, 0, 5, 5, 0, 0, 0,
];

const QUEEN_TABLE = [
  -20, -10, -10, -5, -5, -10, -10, -20,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -10, 0, 5, 5, 5, 5, 0, -10,
  -5, 0, 5, 5, 5, 5, 0, -5,
  0, 0, 5, 5, 5, 5, 0, -5,
  -10, 5, 5, 5, 5, 5, 0, -10,
  -10, 0, 5, 0, 0, 0, 0, -10,
  -20, -10, -10, -5, -5, -10, -10, -20,
];

const KING_TABLE = [
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -20, -30, -30, -40, -40, -30, -30, -20,
  -10, -20, -20, -20, -20, -20, -20, -10,
  20, 20, 0, 0, 0, 0, 20, 20,
  20, 30, 10, 0, 0, 10, 30, 20,
];

const PIECE_SQUARE_TABLES: Record<string, number[]> = {
  p: PAWN_TABLE,
  n: KNIGHT_TABLE,
  b: BISHOP_TABLE,
  r: ROOK_TABLE,
  q: QUEEN_TABLE,
  k: KING_TABLE,
};

const MATE = 100000;
const INFINITY = 1_000_000;
const ROOT_SEARCH_DEPTH = 1;
const TACTIC_LIMIT = 4;
const MATE_PULL = 6.5;

/**
 * Map a search score to a bounded tactical pull. The smooth curve keeps the
 * order of small and large advantages, and a mate gets its own higher tier.
 * A perfect memory match at fidelity 100 can still reach past MATE_PULL.
 */
function tacticalPull(tactical: number): number {
  if (Math.abs(tactical) >= MATE - 1000) return Math.sign(tactical) * MATE_PULL;
  return TACTIC_LIMIT * Math.tanh(tactical / 350);
}

export interface AiDecision {
  move: Move;
  reason: string;
}

function evaluateWhite(game: Chess): number {
  let score = 0;
  let whiteBishops = 0;
  let blackBishops = 0;
  const board = game.board();

  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      const piece = board[row][col];
      if (!piece) continue;
      const table = PIECE_SQUARE_TABLES[piece.type];
      const index = piece.color === 'w' ? row * 8 + col : (7 - row) * 8 + col;
      const value = PIECE_VALUE[piece.type] + table[index];
      score += piece.color === 'w' ? value : -value;
      if (piece.type === 'b') {
        if (piece.color === 'w') whiteBishops += 1;
        else blackBishops += 1;
      }
    }
  }

  if (whiteBishops >= 2) score += 28;
  if (blackBishops >= 2) score -= 28;
  return score;
}

function evaluateForSideToMove(game: Chess): number {
  const whiteScore = evaluateWhite(game);
  return game.turn() === 'w' ? whiteScore : -whiteScore;
}

function moveOrderScore(move: Move): number {
  let score = 0;
  if (move.captured) score += 100 + PIECE_VALUE[move.captured] / 10;
  if (move.promotion) score += 800;
  if (move.san.includes('+') || move.san.includes('#')) score += 60;
  if (move.flags.includes('k') || move.flags.includes('q')) score += 30;
  return score;
}

function negamax(game: Chess, depth: number, alpha: number, beta: number): number {
  // At a leaf, only static evaluation is needed. The parent checks for mate on checking moves.
  if (depth <= 0) return evaluateForSideToMove(game);

  const moves = game.moves({ verbose: true });
  if (moves.length === 0) {
    if (game.isCheckmate()) return -(MATE - depth * 100);
    return 0;
  }

  moves.sort((a, b) => moveOrderScore(b) - moveOrderScore(a));
  let best = -INFINITY;
  let currentAlpha = alpha;

  for (const move of moves) {
    game.move(move);
    let score: number;
    const givesCheck = move.san.includes('+') || move.san.includes('#');
    if (givesCheck && game.isCheckmate()) {
      score = MATE - depth * 100;
    } else {
      score = -negamax(game, depth - 1, -beta, -currentAlpha);
    }
    game.undo();
    if (score > best) best = score;
    if (score > currentAlpha) currentAlpha = score;
    if (currentAlpha >= beta) break;
  }

  return best;
}

/** Search the position after a candidate move, from the candidate mover's view. */
function searchAfterMove(game: Chess, depth: number): number {
  if (game.isCheckmate()) return MATE;
  if (game.isDraw()) return 0;
  return -negamax(game, depth, -INFINITY, INFINITY);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function chooseWeighted<T>(items: T[], weights: number[], rng: () => number): T {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (total <= 0) return items[Math.floor(rng() * items.length) % items.length];
  let roll = rng() * total;
  for (let i = 0; i < items.length; i += 1) {
    roll -= weights[i];
    if (roll <= 0) return items[i];
  }
  return items[items.length - 1];
}

/**
 * Choose a move for the clone.
 * - fidelity 0: sound, engine-like instincts.
 * - fidelity 100: follows the learned positions and habits as closely as possible.
 */
export function chooseAIMove(
  fen: string,
  style: ColorStyle,
  fidelity: number,
  rng: () => number = Math.random,
): AiDecision | null {
  const game = new Chess(fen);
  const moves = game.moves({ verbose: true });
  if (moves.length === 0) return null;

  const mover = game.turn();
  const colorLabel = mover === 'w' ? 'White' : 'Black';
  const f = clamp(fidelity, 0, 100) / 100;
  const ply = (game.moveNumber() - 1) * 2 + (mover === 'w' ? 0 : 1);
  const memory = style.positions[positionKey(fen)];
  const memoryTotal = memory?.total ?? 0;
  const plyTotal = style.plyCounts[String(ply)] ?? 0;
  const movesMade = Math.max(1, style.moves);
  const gamesPlayed = Math.max(1, style.games);
  const captureRate = style.captures / movesMade;
  const checkRate = style.checks / movesMade;
  const castleRate = Math.min(1, style.castles / gamesPlayed);

  const candidates = moves.map((move) => {
    game.move(move);
    const tactical = searchAfterMove(game, ROOT_SEARCH_DEPTH);
    game.undo();

    const exactCount = memory?.moves[move.san] ?? 0;
    const exactProbability = memoryTotal > 0 ? exactCount / memoryTotal : 0;
    const patternCount = style.patterns[openingPatternKey(ply, move.piece, move.to)] ?? 0;
    const habitProbability = plyTotal > 0 ? patternCount / plyTotal : 0;
    const isCapture = Boolean(move.captured) || move.flags.includes('e');
    const isCheck = move.san.includes('+') || move.san.includes('#');
    const isCastle = move.flags.includes('k') || move.flags.includes('q');

    // A winning tactic still matters, but memory can override it at high fidelity.
    const tacticalScore = tacticalPull(tactical);
    const memoryScore = f * (5.8 * exactProbability + 1.5 * habitProbability);
    const captureBias = isCapture ? f * (captureRate - 0.18) * 2.2 : 0;
    const checkBias = isCheck ? f * (checkRate - 0.08) * 2.4 : 0;
    const castleBias = isCastle ? f * (castleRate - 0.35) * 2.4 : 0;

    // Without memory, guide the opening toward natural developing moves.
    const isOpening = ply < 16;
    const fromHomeRank = (mover === 'w' && move.from[1] === '1') || (mover === 'b' && move.from[1] === '8');
    const isDevelopment = isOpening && fromHomeRank && (move.piece === 'n' || move.piece === 'b');
    const isCenterPush = isOpening && move.piece === 'p' && (move.to[0] === 'd' || move.to[0] === 'e');
    const isWingPawn = isOpening && move.piece === 'p' && (move.to[0] === 'a' || move.to[0] === 'h') && !isCapture;
    const isFlankPawn = isOpening && fromHomeRank && move.piece === 'p' && (move.to[0] === 'f' || move.to[0] === 'g') && !isCapture;
    const isEarlyKingMove = ply < 24 && move.piece === 'k' && !isCastle;
    const openingBonus =
      (isDevelopment ? 0.22 : 0) +
      (isCenterPush ? 0.2 : 0) +
      (isCastle ? 0.3 : 0) -
      (isWingPawn ? 0.22 : 0) -
      (isFlankPawn ? 0.1 : 0) -
      (isEarlyKingMove ? 0.4 : 0);

    const noise = (rng() - 0.5) * (0.3 - 0.16 * f);
    const score = tacticalScore + memoryScore + captureBias + checkBias + castleBias + openingBonus + noise;

    let reason = 'Your profile has no exact match here, so I played a sound move.';
    if (exactCount > 0) {
      reason = `You played ${move.san} here ${exactCount} ${exactCount === 1 ? 'time' : 'times'} as ${colorLabel}. I copied it.`;
    } else if (habitProbability >= 0.12) {
      reason = `You often choose ${move.san} in this kind of spot as ${colorLabel}.`;
    } else if (isCapture && captureBias > 0.2) {
      reason = 'You tend to take captures, so I looked for this one.';
    } else if (isCastle && castleBias > 0.18) {
      reason = 'You castle early in your games, so I looked for this one.';
    } else if (isCheck && checkBias > 0.2) {
      reason = 'You like to give checks, so I looked for this one.';
    }

    return { move, tactical, score, reason };
  });

  // At high fidelity the clone commits harder to its best match.
  const temperature = 0.42 - 0.24 * f;
  const bestScore = Math.max(...candidates.map((candidate) => candidate.score));
  const weights = candidates.map((candidate) => {
    const gap = candidate.score - bestScore;
    // Avoid Math.exp underflow on very large gaps.
    return Math.exp(clamp(gap / temperature, -40, 0));
  });

  return chooseWeighted(candidates, weights, rng);
}
