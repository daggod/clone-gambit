import { Chess } from 'chess.js';
import type { Color } from './style';

export type EngineStatus = 'loading' | 'ready' | 'error';

/** UCI score, from the side-to-move's point of view. */
export interface EngineScore {
  type: 'cp' | 'mate';
  value: number;
}

export interface AnalysisResult {
  fen: string;
  depth: number;
  score: EngineScore | null;
  pv: string[];
  nodes: number;
  nps: number;
  bestMove: string | null;
}

export interface LiveAnalysis extends AnalysisResult {
  turn: Color;
}

export type Verdict = 'best' | 'excellent' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';

export interface VerdictInfo {
  verdict: Verdict;
  loss: number;
  accuracy: number;
  label: string;
}

interface SearchRequest {
  fen: string;
  depth: number;
  resolve: (result: AnalysisResult | null) => void;
  reject: (error: Error) => void;
}

interface ActiveSearch extends SearchRequest {
  bestMove: string | null;
  depth: number;
  score: EngineScore | null;
  pv: string[];
  nodes: number;
  nps: number;
}

const ENGINE_FILE = 'engine/stockfish-19-lite-single.js';

function baseUrl(): string {
  const base = import.meta.env.BASE_URL || '/';
  return base.endsWith('/') ? base : `${base}/`;
}

/**
 * StockfishClient talks UCI to a Web Worker.
 * Only one search runs at a time. A newer request cancels an older one.
 */
export class StockfishClient {
  private worker: Worker | null = null;
  private ready = false;
  private current: ActiveSearch | null = null;
  private queued: SearchRequest | null = null;
  private discardNextBestMove = false;
  private initPromise: Promise<void> | null = null;
  private onStatus: (status: EngineStatus, detail?: string) => void;
  private initResolve: (() => void) | null = null;
  private initReject: ((error: Error) => void) | null = null;
  private initTimer: number | null = null;
  private disposed = false;

  constructor(onStatus: (status: EngineStatus, detail?: string) => void) {
    this.onStatus = onStatus;
  }

  init(): Promise<void> {
    if (this.initPromise) return this.initPromise;
    this.initPromise = new Promise<void>((resolve, reject) => {
      this.initResolve = resolve;
      this.initReject = reject;
      let worker: Worker;
      try {
        worker = new Worker(`${baseUrl()}${ENGINE_FILE}`);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Could not start the engine worker.';
        this.onStatus('error', message);
        reject(new Error(message));
        return;
      }
      this.worker = worker;

      this.initTimer = window.setTimeout(() => {
        if (this.ready || this.worker !== worker) return;
        worker.terminate();
        this.worker = null;
        const error = new Error('Stockfish took too long to load.');
        this.onStatus('error', error.message);
        this.initReject?.(error);
      }, 25000);

      worker.onmessage = (event: MessageEvent<unknown>) => {
        const line = typeof event.data === 'string' ? event.data : String(event.data ?? '');
        this.handleLine(line);
      };

      worker.onerror = (event: ErrorEvent) => {
        const message = event.message || 'The Stockfish worker failed to load.';
        this.clearInitTimer();
        this.onStatus('error', message);
        this.failCurrent(new Error(message));
        if (this.worker === worker) this.worker = null;
        worker.terminate();
        if (!this.ready) this.initReject?.(new Error(message));
      };

      worker.postMessage('uci');
      worker.postMessage('isready');
    });
    return this.initPromise;
  }

  private clearInitTimer(): void {
    if (this.initTimer !== null) {
      window.clearTimeout(this.initTimer);
      this.initTimer = null;
    }
  }

  private handleLine(line: string): void {
    if (line === 'readyok') {
      if (!this.ready) {
        this.ready = true;
        this.clearInitTimer();
        this.onStatus('ready');
        this.initResolve?.();
      }
      this.pump();
      return;
    }

    if (line.startsWith('info ')) {
      if (this.discardNextBestMove || !this.current) return;
      this.parseInfo(line, this.current);
      return;
    }

    if (line.startsWith('bestmove')) {
      const bestMove = line.split(/\s+/)[1] ?? null;
      if (this.discardNextBestMove) {
        this.discardNextBestMove = false;
        this.pump();
        return;
      }
      const active = this.current;
      this.current = null;
      if (active) {
        active.resolve({
          fen: active.fen,
          depth: active.depth,
          score: active.score,
          pv: active.pv,
          nodes: active.nodes,
          nps: active.nps,
          bestMove: bestMove && bestMove !== '(none)' ? bestMove : null,
        });
      }
      this.pump();
    }
  }

  private parseInfo(line: string, active: ActiveSearch): void {
    const tokens = line.split(/\s+/);
    let multipv = 1;
    for (let i = 1; i < tokens.length; i += 1) {
      const token = tokens[i];
      if (token === 'multipv') {
        multipv = Number(tokens[i + 1]) || 1;
      } else if (token === 'depth') {
        const depth = Number(tokens[i + 1]);
        if (Number.isFinite(depth)) active.depth = depth;
      } else if (token === 'nodes') {
        const nodes = Number(tokens[i + 1]);
        if (Number.isFinite(nodes)) active.nodes = nodes;
      } else if (token === 'nps') {
        const nps = Number(tokens[i + 1]);
        if (Number.isFinite(nps)) active.nps = nps;
      } else if (token === 'score') {
        const type = tokens[i + 1];
        const value = Number(tokens[i + 2]);
        if (multipv === 1 && (type === 'cp' || type === 'mate') && Number.isFinite(value)) {
          active.score = { type, value };
        }
      } else if (token === 'pv') {
        if (multipv === 1) active.pv = tokens.slice(i + 1);
        break;
      }
    }
  }

  private pump(): void {
    if (!this.ready || this.disposed || this.current || this.discardNextBestMove || !this.queued) return;
    const request = this.queued;
    this.queued = null;
    this.current = {
      ...request,
      bestMove: null,
      depth: 0,
      score: null,
      pv: [],
      nodes: 0,
      nps: 0,
    };
    this.worker?.postMessage(`position fen ${request.fen}`);
    this.worker?.postMessage(`go depth ${request.depth}`);
  }

  private failCurrent(error: Error): void {
    const active = this.current;
    this.current = null;
    active?.reject(error);
    if (this.queued) {
      const queued = this.queued;
      this.queued = null;
      queued.reject(error);
    }
  }

  /** Resolves with null when a newer search replaces this one. */
  analyze(fen: string, depth = 12): Promise<AnalysisResult | null> {
    if (!this.worker || !this.ready) {
      return Promise.reject(new Error('Stockfish is not ready yet.'));
    }
    return new Promise<AnalysisResult | null>((resolve, reject) => {
      const request: SearchRequest = { fen, depth, resolve, reject };
      if (this.queued) {
        this.queued.resolve(null);
      }
      if (this.current) {
        // Ask the engine to stop. Its bestmove reply is discarded before the new search starts.
        this.current.resolve(null);
        this.current = null;
        this.discardNextBestMove = true;
        this.worker?.postMessage('stop');
        this.queued = request;
      } else if (this.discardNextBestMove) {
        this.queued = request;
      } else {
        this.queued = request;
        this.pump();
      }
    });
  }

  dispose(): void {
    this.disposed = true;
    this.clearInitTimer();
    this.current?.resolve(null);
    this.queued?.resolve(null);
    this.current = null;
    this.queued = null;
    this.worker?.terminate();
    this.worker = null;
  }
}

/** White's expected score (0 to 1). Suitable for an evaluation bar. */
export function winProbabilityWhite(score: EngineScore | null, turn: Color): number {
  if (!score) return 0.5;
  if (score.type === 'mate') {
    const whiteMate = turn === 'w' ? score.value : -score.value;
    if (whiteMate === 0) return turn === 'b' ? 1 : 0;
    return whiteMate > 0 ? 1 : 0;
  }
  const whiteCp = turn === 'w' ? score.value : -score.value;
  return 1 / (1 + Math.exp(-whiteCp / 350));
}

/** A compact eval label from White's point of view: +0.4, -1.2, +M3, 1–0. */
export function formatWhiteEval(score: EngineScore | null, turn: Color, digits = 1): string {
  if (!score) return '—';
  if (score.type === 'mate') {
    const whiteMate = turn === 'w' ? score.value : -score.value;
    if (whiteMate === 0) return turn === 'b' ? '1–0' : '0–1';
    return `${whiteMate > 0 ? '+' : '−'}M${Math.abs(whiteMate)}`;
  }
  const whiteCp = turn === 'w' ? score.value : -score.value;
  if (Math.abs(whiteCp) < 5) return '0.0';
  const value = (Math.abs(whiteCp) / 100).toFixed(digits);
  return `${whiteCp > 0 ? '+' : '−'}${value}`;
}

export function summarizeEval(score: EngineScore | null, turn: Color, gameOver = false): string {
  if (!score) return 'Waiting for Stockfish…';
  if (gameOver) {
    if (score.type === 'mate') return turn === 'b' ? 'Checkmate. White wins.' : 'Checkmate. Black wins.';
    return 'The game is over.';
  }
  if (score.type === 'mate') {
    const whiteMate = turn === 'w' ? score.value : -score.value;
    if (whiteMate === 0) return turn === 'b' ? 'Checkmate. White wins.' : 'Checkmate. Black wins.';
    return whiteMate > 0
      ? `White has a forced mate in ${Math.abs(whiteMate)}.`
      : `Black has a forced mate in ${Math.abs(whiteMate)}.`;
  }
  const whiteCp = turn === 'w' ? score.value : -score.value;
  if (whiteCp > 180) return 'White is winning.';
  if (whiteCp > 70) return 'White is clearly better.';
  if (whiteCp > 25) return 'White is slightly better.';
  if (whiteCp < -180) return 'Black is winning.';
  if (whiteCp < -70) return 'Black is clearly better.';
  if (whiteCp < -25) return 'Black is slightly better.';
  return 'The position is roughly balanced.';
}

export function formatNodes(nodes: number): string {
  if (nodes >= 1_000_000) return `${(nodes / 1_000_000).toFixed(1)}M nodes`;
  if (nodes >= 1_000) return `${(nodes / 1_000).toFixed(1)}k nodes`;
  return `${nodes} nodes`;
}

export function uciToSan(fen: string, uci: string | null): string | null {
  if (!uci) return null;
  try {
    const game = new Chess(fen);
    const move = game.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci[4] as 'q' | 'r' | 'b' | 'n' | undefined,
    });
    return move.san;
  } catch {
    return null;
  }
}

export function pvToLine(fen: string, pv: string[], maxPlies = 8): string {
  if (pv.length === 0) return '';
  try {
    const game = new Chess(fen);
    const parts: string[] = [];
    let first = true;
    for (const uci of pv.slice(0, maxPlies)) {
      const moveNumber = game.moveNumber();
      const turn = game.turn();
      const move = game.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci[4] as 'q' | 'r' | 'b' | 'n' | undefined,
      });
      if (turn === 'w') parts.push(`${moveNumber}. ${move.san}`);
      else if (first) parts.push(`${moveNumber}… ${move.san}`);
      else parts.push(move.san);
      first = false;
    }
    return parts.join(' ');
  } catch {
    return '';
  }
}

function winPercentForUser(
  score: EngineScore,
  userColor: Color,
  turnAtPosition: Color,
): number {
  const white = winProbabilityWhite(score, turnAtPosition);
  return userColor === 'w' ? white : 1 - white;
}

const VERDICT_LABELS: Record<Verdict, string> = {
  best: 'Best move',
  excellent: 'Excellent',
  good: 'Good',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  blunder: 'Blunder',
};

/**
 * Grade a move by how much winning chance the player gave up.
 * evalBefore and evalAfter are UCI scores for the positions before and after the move.
 */
export function gradeMove(
  userColor: Color,
  evalBefore: EngineScore,
  evalAfter: EngineScore,
  playedUci: string,
  bestUci: string | null,
): VerdictInfo {
  const before = winPercentForUser(evalBefore, userColor, userColor);
  const afterTurn: Color = userColor === 'w' ? 'b' : 'w';
  const after = winPercentForUser(evalAfter, userColor, afterTurn);
  const loss = Math.max(0, before - after);

  let verdict: Verdict;
  if (playedUci === bestUci) {
    verdict = 'best';
  } else if (loss < 0.015) {
    verdict = 'best';
  } else if (loss < 0.035) {
    verdict = 'excellent';
  } else if (loss < 0.07) {
    verdict = 'good';
  } else if (loss < 0.13) {
    verdict = 'inaccuracy';
  } else if (loss < 0.24) {
    verdict = 'mistake';
  } else {
    verdict = 'blunder';
  }

  const lossPercent = loss * 100;
  const accuracy = Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * lossPercent) - 3.1669));

  return { verdict, loss, accuracy, label: VERDICT_LABELS[verdict] };
}

export function verdictLabel(verdict: Verdict): string {
  return VERDICT_LABELS[verdict];
}
