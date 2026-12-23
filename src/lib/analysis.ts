import { Chess, type Square } from 'chess.js';
import type { Color } from './style';
import { winProbabilityWhite, type AnalysisResult, type EngineScore } from './stockfish';

/**
 * Move ratings in the style of a chess.com game review:
 * brilliant, great, tricky, book, best, excellent, good, inaccuracy, mistake, miss, blunder.
 */
export type Verdict =
  | 'brilliant'
  | 'great'
  | 'tricky'
  | 'book'
  | 'best'
  | 'excellent'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder';

export const VERDICT_ORDER: Verdict[] = [
  'brilliant',
  'great',
  'tricky',
  'book',
  'best',
  'excellent',
  'good',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];

export const VERDICT_META: Record<Verdict, { label: string }> = {
  brilliant: { label: 'Brilliant' },
  great: { label: 'Great' },
  tricky: { label: 'Tricky' },
  book: { label: 'Book' },
  best: { label: 'Best' },
  excellent: { label: 'Excellent' },
  good: { label: 'Good' },
  inaccuracy: { label: 'Inaccuracy' },
  mistake: { label: 'Mistake' },
  miss: { label: 'Miss' },
  blunder: { label: 'Blunder' },
};

export interface VerdictInfo {
  verdict: Verdict;
  /** Winning chance the mover gave up, from 0 to 1. */
  loss: number;
  /** Accuracy for this move, from 0 to 100. */
  accuracy: number;
  reason: string;
}

export interface ClassifyInput {
  /** The side that made the move. */
  color: Color;
  fenBefore: string;
  fenAfter: string;
  uci: string;
  /** Score before the move, from the mover's point of view. */
  evalBefore: EngineScore;
  /** Score after the move, from the opponent's point of view. */
  evalAfter: EngineScore;
  /**
   * Score of the position before the opponent's last move, from the side to
   * move's point of view. Null when there is no earlier move.
   */
  evalBeforePrevious?: EngineScore | null;
  bestUci: string | null;
  /** True when the move follows the opening book. */
  bookMove: boolean;
  /** True when the move takes back on the same square as the last capture. */
  isRecapture?: boolean;
}

const PIECE_VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

function pieceValue(type: string | null | undefined): number {
  if (!type) return 0;
  return PIECE_VALUE[type] ?? 0;
}

/** Chance that `color` wins, from an engine score for the side to move. */
function winShareFor(color: Color, score: EngineScore, sideToMove: Color): number {
  const white = winProbabilityWhite(score, sideToMove);
  return color === 'w' ? white : 1 - white;
}

/** True when `color` has a forced mate (or the other side is already mated). */
function mateFor(color: Color, score: EngineScore, sideToMove: Color): boolean {
  if (score.type !== 'mate') return false;
  const sideHasMate = score.value > 0;
  const sideIsMated = score.value <= 0;
  return sideToMove === color ? sideHasMate : sideIsMated;
}

/** Accuracy of one move from the winning chance it gave up. */
export function moveAccuracy(loss: number): number {
  const lossPercent = Math.max(0, loss) * 100;
  return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * lossPercent) - 3.1669));
}

interface MoveFacts {
  movedType: string;
  capturedType: string | null;
  promoted: boolean;
  /** The opponent can win material by taking the moved piece. */
  canWinPiece: boolean;
}

function readMoveFacts(fenBefore: string, uci: string): MoveFacts | null {
  if (uci.length < 4) return null;
  try {
    const game = new Chess(fenBefore);
    const move = game.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: (uci[4] as 'q' | 'r' | 'b' | 'n' | undefined) ?? undefined,
    });
    const after = new Chess(move.after);
    const opponent: Color = move.color === 'w' ? 'b' : 'w';
    const movedType = move.promotion ?? move.piece;
    const movedValue = pieceValue(movedType);
    const defended = after.isAttacked(move.to as Square, move.color);
    // Taking the piece wins material only with a cheaper attacker, or with the king
    // when the piece is not defended. An equal trade is not a sacrifice.
    const canWinPiece = after.attackers(move.to as Square, opponent).some((square) => {
      const attacker = after.get(square);
      if (!attacker) return false;
      if (attacker.type === 'k') return !defended;
      return pieceValue(attacker.type) < movedValue;
    });
    return {
      movedType,
      capturedType: move.captured ?? null,
      promoted: Boolean(move.promotion),
      canWinPiece,
    };
  } catch {
    return null;
  }
}

/** A sacrifice: the move gives up at least two points of material and the piece can be won. */
function isSacrifice(facts: MoveFacts | null, isRecapture: boolean): boolean {
  if (!facts || isRecapture || facts.promoted) return false;
  const given = pieceValue(facts.movedType) - pieceValue(facts.capturedType);
  return given >= 2 && facts.canWinPiece;
}

/**
 * A trap: after the move the moved piece forks two valuable pieces, or gives
 * check while attacking a valuable piece. Only the mover's side moves, so the
 * side to move in the FEN is flipped for the check.
 */
function setsTrap(fenAfter: string, color: Color, uci: string): boolean {
  if (uci.length < 4) return false;
  try {
    const square = uci.slice(2, 4) as Square;
    if (uci[4]) return false; // promotions are rated on their own
    const parts = fenAfter.split(' ');
    parts[1] = color;
    parts[3] = '-';
    const attackGame = new Chess(parts.join(' '));
    const moved = attackGame.get(square);
    if (!moved || moved.color !== color) return false;

    const targets: number[] = [];
    for (const move of attackGame.moves({ square, verbose: true })) {
      if (move.captured) targets.push(pieceValue(move.captured));
    }
    const valuable = targets.filter((value) => value >= 3).length;
    const check = new Chess(fenAfter).inCheck();
    return valuable >= 2 || (check && valuable >= 1);
  } catch {
    return false;
  }
}

function buildReason(verdict: Verdict, mateBefore: boolean): string {
  switch (verdict) {
    case 'brilliant':
      return 'Brilliant! You give up material and stay winning.';
    case 'great':
      return 'Great move! This changes the game in your favour.';
    case 'tricky':
      return 'Tricky move. It sets a trap for your opponent.';
    case 'book':
      return 'Book move. This follows known opening theory.';
    case 'best':
      return 'Best move. Stockfish agrees with this choice.';
    case 'excellent':
      return 'Excellent move. You kept almost all of your advantage.';
    case 'good':
      return 'Good move. You gave up only a little.';
    case 'miss':
      return mateBefore
        ? 'Miss. You had a forced mate, and this move lets it go.'
        : 'Miss. You had a winning position, and this move lets it slip.';
    case 'inaccuracy':
      return 'Inaccuracy. A better move was available.';
    case 'mistake':
      return 'Mistake. This move gives your opponent an edge.';
    case 'blunder':
      return 'Blunder. This move loses a lot of winning chances.';
    default:
      return '';
  }
}

/**
 * Rate one move. It uses the Stockfish scores before and after the move,
 * the engine's best move, the opening book, and board facts for sacrifices
 * and traps.
 */
export function classifyMove(input: ClassifyInput): VerdictInfo {
  const opponent: Color = input.color === 'w' ? 'b' : 'w';
  const winBefore = winShareFor(input.color, input.evalBefore, input.color);
  const winAfter = winShareFor(input.color, input.evalAfter, opponent);
  const winBeforePrevious = input.evalBeforePrevious
    ? winShareFor(input.color, input.evalBeforePrevious, opponent)
    : null;
  const loss = Math.max(0, winBefore - winAfter);
  const mateBefore = mateFor(input.color, input.evalBefore, input.color);
  const mateAfter = mateFor(input.color, input.evalAfter, opponent);
  const matchesBest = Boolean(input.bestUci && input.uci === input.bestUci);
  // "Best or nearly best" for the special ratings; only the exact top move is "Best".
  const bestOrNear = matchesBest || loss < 0.015;

  const facts = readMoveFacts(input.fenBefore, input.uci);
  const sacrifice = isSacrifice(facts, Boolean(input.isRecapture));
  const trap = setsTrap(input.fenAfter, input.color, input.uci);
  const missedWin = mateBefore
    ? !mateAfter
    : winBefore >= 0.88 && winAfter < 0.72;
  // A good sacrifice: best or nearly best, not already completely winning, and
  // not a bad position afterwards.
  const brilliant = sacrifice && bestOrNear && winAfter >= 0.55 && winBefore < 0.985;
  // A great move changes the outcome after the opponent's last move: equal or
  // losing becomes equal or winning.
  const turnaround =
    winBeforePrevious !== null &&
    ((winBeforePrevious <= 0.35 && winAfter >= 0.55) ||
      (winBeforePrevious <= 0.6 && winAfter >= 0.75));

  let verdict: Verdict;

  if (input.bookMove && loss < 0.05 && !brilliant) {
    verdict = 'book';
  } else if (brilliant) {
    verdict = 'brilliant';
  } else if (bestOrNear && !mateBefore && (mateAfter || turnaround)) {
    verdict = 'great';
  } else if (matchesBest) {
    verdict = 'best';
  } else if (missedWin) {
    verdict = 'miss';
  } else if (bestOrNear || loss < 0.02) {
    verdict = 'excellent';
  } else if (loss < 0.1) {
    // A good or inaccurate move that sets a trap, like a fork or a check
    // that attacks a piece. Recaptures do not count.
    if (trap && !input.isRecapture && winBefore < 0.88) verdict = 'tricky';
    else verdict = loss < 0.05 ? 'good' : 'inaccuracy';
  } else if (loss < 0.2) {
    verdict = 'mistake';
  } else {
    verdict = 'blunder';
  }

  return {
    verdict,
    loss,
    accuracy: moveAccuracy(loss),
    reason: buildReason(verdict, mateBefore),
  };
}

/** Evaluation of a finished position. Null while the game is not over. */
export function terminalAnalysis(fen: string): AnalysisResult | null {
  try {
    const game = new Chess(fen);
    if (!game.isGameOver()) return null;
    return {
      fen,
      depth: 0,
      score: game.isCheckmate() ? { type: 'mate', value: 0 } : { type: 'cp', value: 0 },
      pv: [],
      nodes: 0,
      nps: 0,
      bestMove: null,
    };
  } catch {
    return null;
  }
}

/** Accuracy summary for a list of graded moves (0 to 100), or null when empty. */
export function averageAccuracy(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}
