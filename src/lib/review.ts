import { Chess } from 'chess.js';
import type { Actor } from './game';
import type { Color } from './style';
import { classifyMove, terminalAnalysis, type Verdict } from './analysis';
import { isBookMove } from './openings';
import {
  uciToSan,
  type AnalysisResult,
  type EngineScore,
  type StockfishClient,
} from './stockfish';

/** One move of a game, with the board facts its rating needs. */
export interface ReviewMoveInput {
  san: string;
  color: Color;
  actor: Actor;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  captured?: string;
}

export interface ReviewedMove {
  verdict: Verdict | 'unavailable';
  accuracy: number;
  loss: number;
  reason: string;
  bestSan: string | null;
  evalBefore: EngineScore | null;
  evalAfter: EngineScore | null;
}

/** Engine result per position. Index 0 is the position before the first move. */
export type EvalMap = Map<number, AnalysisResult | null>;

/** Rebuild the move facts of a saved game from its SAN list. Null when a move is not legal. */
export function replayMoves(
  moves: { san: string; color: Color; actor: Actor }[],
): ReviewMoveInput[] | null {
  const game = new Chess();
  const inputs: ReviewMoveInput[] = [];
  try {
    for (const move of moves) {
      const played = game.move(move.san);
      inputs.push({
        san: move.san,
        color: move.color,
        actor: move.actor,
        uci: played.lan,
        fenBefore: played.before,
        fenAfter: played.after,
        captured: played.captured,
      });
    }
  } catch {
    return null;
  }
  return inputs;
}

/** Analyse every position of a game, from the first move to the last move. */
export async function analyzePositions(
  moves: ReviewMoveInput[],
  client: StockfishClient,
  peek: (fen: string) => AnalysisResult | undefined,
  isCancelled: () => boolean,
  onProgress: (evals: EvalMap, done: number) => void,
): Promise<EvalMap> {
  await client.init();
  const count = moves.length;
  const localCache = new Map<string, AnalysisResult>();
  const results: EvalMap = new Map();
  onProgress(new Map(results), 0);

  for (let index = 0; index <= count; index += 1) {
    if (isCancelled()) return results;
    const fen = index === 0 ? moves[0].fenBefore : moves[index - 1].fenAfter;
    let analysis =
      localCache.get(fen) ?? peek(fen) ?? terminalAnalysis(fen) ?? null;
    if (!analysis) {
      analysis = await client.analyze(fen);
      if (isCancelled()) return results;
      if (analysis) localCache.set(fen, analysis);
    }
    results.set(index, analysis ?? null);
    onProgress(new Map(results), index + 1);
  }
  return results;
}

/** Rate every move of a game from the engine score of each position. */
export function rateMoves(moves: ReviewMoveInput[], evals: EvalMap): ReviewedMove[] {
  const sans = moves.map((move) => move.san);
  return moves.map((move, index) => {
    const before = evals.get(index) ?? null;
    const after = evals.get(index + 1) ?? null;
    const bestUci = before?.bestMove ?? before?.pv[0] ?? null;
    const base: ReviewedMove = {
      verdict: 'unavailable',
      accuracy: 0,
      loss: 0,
      reason: '',
      bestSan: uciToSan(move.fenBefore, bestUci),
      evalBefore: before?.score ?? null,
      evalAfter: after?.score ?? null,
    };
    if (!before?.score || !after?.score) return base;

    const previous = index > 0 ? moves[index - 1] : null;
    const isRecapture = Boolean(
      previous?.captured && previous.uci.slice(2, 4) === move.uci.slice(2, 4),
    );
    const twoPliesBack = index > 0 ? evals.get(index - 1) : null;
    const info = classifyMove({
      color: move.color,
      fenBefore: move.fenBefore,
      fenAfter: move.fenAfter,
      uci: move.uci,
      evalBefore: before.score,
      evalAfter: after.score,
      evalBeforePrevious: twoPliesBack?.score ?? null,
      bestUci,
      bookMove: isBookMove(sans.slice(0, index + 1)),
      isRecapture,
    });
    return {
      ...base,
      verdict: info.verdict,
      accuracy: info.accuracy,
      loss: info.loss,
      reason: info.reason,
    };
  });
}
