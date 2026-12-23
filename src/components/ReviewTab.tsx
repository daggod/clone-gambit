import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import type { Color } from '../lib/style';
import type { Actor, GameResult, MoveRecord } from '../lib/game';
import {
  averageAccuracy,
  VERDICT_META,
  VERDICT_ORDER,
  type Verdict,
} from '../lib/analysis';
import {
  formatWhiteEval,
  StockfishClient,
  winProbabilityWhite,
  type AnalysisResult,
} from '../lib/stockfish';
import { detectOpening } from '../lib/openings';
import { COLOR_NAME } from '../lib/game';
import {
  analyzePositions,
  rateMoves,
  type EvalMap,
  type ReviewMoveInput,
  type ReviewedMove as MoveRating,
} from '../lib/review';
import { ReplayBoard } from './ReplayBoard';

const AUTOPLAY_MS = 900;

interface ReviewedMove extends MoveRating {
  record: MoveRecord;
}

interface ReviewTabProps {
  /** Changes when a new game starts. The review restarts. */
  gameKey: string;
  moves: MoveRecord[];
  playerColor: Color;
  result: GameResult | null;
  /** Returns a cached Stockfish result for a position, when one exists. */
  peekCache: (fen: string) => AnalysisResult | undefined;
  /** Gives the finished ratings of every move to the game, so History can reuse them. */
  onRated: (verdicts: (Verdict | 'unavailable')[]) => void;
  onBackToGame: () => void;
}

interface ActorSummary {
  accuracy: number | null;
  counts: Record<Verdict, number>;
  graded: number;
}

function emptyCounts(): Record<Verdict, number> {
  const counts = {} as Record<Verdict, number>;
  VERDICT_ORDER.forEach((verdict) => {
    counts[verdict] = 0;
  });
  return counts;
}

function verdictTag(verdict: Verdict | 'unavailable'): string {
  return verdict === 'unavailable' ? '…' : VERDICT_META[verdict].label;
}

export function ReviewTab({
  gameKey,
  moves,
  playerColor,
  result,
  peekCache,
  onRated,
  onBackToGame,
}: ReviewTabProps) {
  const total = moves.length;
  const sans = useMemo(() => moves.map((move) => move.san), [moves]);
  const opening = useMemo(() => detectOpening(sans), [sans]);

  const [evals, setEvals] = useState<EvalMap>(new Map());
  const [done, setDone] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [ply, setPly] = useState(total);
  const [autoplay, setAutoplay] = useState(false);
  const peekRef = useRef(peekCache);
  peekRef.current = peekCache;
  const activeCellRef = useRef<HTMLButtonElement | null>(null);

  const finishReason = result?.type ?? '';

  const inputs: ReviewMoveInput[] = useMemo(
    () =>
      moves.map((move) => ({
        san: move.san,
        color: move.color,
        actor: move.actor,
        uci: move.uci,
        fenBefore: move.fenBefore,
        fenAfter: move.fenAfter,
        captured: move.captured,
      })),
    [moves],
  );
  const inputsRef = useRef(inputs);
  inputsRef.current = inputs;

  // Analyse every position from move one to the last move with a private engine.
  useEffect(() => {
    const list = inputsRef.current;
    const count = list.length;
    setEvals(new Map());
    setDone(0);
    setError(null);
    setPly(count);
    setAutoplay(false);
    if (count === 0) return;

    let cancelled = false;
    const client = new StockfishClient(() => undefined);
    analyzePositions(
      list,
      client,
      (target) => peekRef.current(target),
      () => cancelled,
      (next, progress) => {
        if (cancelled) return;
        setEvals(next);
        setDone(progress);
      },
    ).catch((initError: unknown) => {
      if (cancelled) return;
      setError(initError instanceof Error ? initError.message : 'Stockfish failed to load.');
    });

    return () => {
      cancelled = true;
      client.dispose();
    };
  }, [gameKey, finishReason, total]);

  const reviewed: ReviewedMove[] = useMemo(
    () =>
      rateMoves(inputs, evals).map((rating, index) => ({
        ...rating,
        record: moves[index],
      })),
    [inputs, evals, moves],
  );

  const summaries = useMemo(() => {
    const build = (actor: Actor): ActorSummary => {
      const counts = emptyCounts();
      const accuracies: number[] = [];
      for (const item of reviewed) {
        if (item.record.actor !== actor || item.verdict === 'unavailable') continue;
        counts[item.verdict] += 1;
        accuracies.push(item.accuracy);
      }
      return {
        accuracy: averageAccuracy(accuracies),
        counts,
        graded: accuracies.length,
      };
    };
    return { you: build('you'), ai: build('ai') };
  }, [reviewed]);

  // Keyboard control: step through the game like a video.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        setAutoplay(false);
        setPly((current) => Math.max(0, current - 1));
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        setAutoplay(false);
        setPly((current) => Math.min(total, current + 1));
      } else if (event.key === 'Home') {
        event.preventDefault();
        setAutoplay(false);
        setPly(0);
      } else if (event.key === 'End') {
        event.preventDefault();
        setAutoplay(false);
        setPly(total);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [total]);

  useEffect(() => {
    if (!autoplay) return;
    if (ply >= total) {
      setAutoplay(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setPly((current) => Math.min(total, current + 1));
    }, AUTOPLAY_MS);
    return () => window.clearTimeout(timer);
  }, [autoplay, ply, total]);

  useEffect(() => {
    activeCellRef.current?.scrollIntoView({ block: 'nearest' });
  }, [ply]);

  const positionEval = evals.get(ply) ?? null;
  const sideToMove: Color =
    ply === 0 ? 'w' : moves[ply - 1]?.color === 'w' ? 'b' : 'w';
  const evalShare = positionEval?.score
    ? winProbabilityWhite(positionEval.score, sideToMove)
    : 0.5;
  const evalLabel = positionEval?.score
    ? formatWhiteEval(positionEval.score, sideToMove)
    : '—';
  const selected = ply > 0 ? reviewed[ply - 1] ?? null : null;
  const analysed = done;
  const positionCount = total + 1;
  const stillAnalysing = analysed < positionCount;

  // Give the finished ratings to the game, so History shows the same ratings.
  const onRatedRef = useRef(onRated);
  onRatedRef.current = onRated;
  const reportedRef = useRef('');
  useEffect(() => {
    if (stillAnalysing || total === 0) return;
    const verdicts = reviewed.map((item) => item.verdict);
    const key = `${gameKey}:${verdicts.join(',')}`;
    if (reportedRef.current === key) return;
    reportedRef.current = key;
    onRatedRef.current(verdicts);
  }, [stillAnalysing, reviewed, gameKey, total]);

  const selectedTurn = selected
    ? selected.record.color === 'w'
      ? 'White'
      : 'Black'
    : '';

  if (total === 0) {
    return (
      <div className="tab-page">
        <div className="tab-head">
          <div>
            <span className="card-kicker">Review</span>
            <h2 className="tab-title">How the game went</h2>
            <p className="tab-copy">
              Play a few moves in the Play tab. Then come back here to see every move rated from
              move one to the last move.
            </p>
          </div>
          <button type="button" className="btn btn-ghost" onClick={onBackToGame}>
            <ArrowLeft size={15} />
            Back to game
          </button>
        </div>
        <div className="card tab-empty">
          <strong>No moves to review yet</strong>
          <p>The review shows both sides: you and Doppelganger. Stockfish rates every move.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="tab-page">
      <div className="tab-head">
        <div>
          <span className="card-kicker">Game review</span>
          <h2 className="tab-title">How the game went</h2>
          <p className="tab-copy">
            {stillAnalysing
              ? `Stockfish is checking position ${Math.min(analysed, total)} of ${total}…`
              : `Every move from move one to move ${total}, rated by Stockfish.`}
          </p>
        </div>
        <button type="button" className="btn btn-ghost" onClick={onBackToGame}>
          <ArrowLeft size={15} />
          Back to game
        </button>
      </div>

      {error && (
        <div className="engine-error" role="alert">
          <strong>Stockfish could not load.</strong>
          <span>{error} The review needs the engine to rate the moves.</span>
        </div>
      )}

      <div className="review-layout">
        <section className="card replay-card" aria-label="Game review board">
          <div className="replay-topline">
            <span className="card-kicker">Move {ply} of {total}</span>
            <span className="replay-side">
              {ply === 0 ? 'Starting position' : `${selectedTurn} played ${moves[ply - 1]?.san}`}
            </span>
          </div>

          <ReplayBoard
            sans={sans}
            ply={ply}
            orientation={playerColor}
            showEval
            evalShare={evalShare}
            evalLabel={evalLabel}
            evalPending={stillAnalysing && !evals.has(ply)}
          />

          <div className="replay-controls" role="group" aria-label="Replay controls">
            <button
              type="button"
              className="replay-btn"
              onClick={() => {
                setAutoplay(false);
                setPly(0);
              }}
              disabled={ply === 0}
              aria-label="First position"
              title="First position"
            >
              <SkipBack size={15} />
            </button>
            <button
              type="button"
              className="replay-btn"
              onClick={() => {
                setAutoplay(false);
                setPly((current) => Math.max(0, current - 1));
              }}
              disabled={ply === 0}
              aria-label="Previous move"
              title="Previous move"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              className="replay-btn primary"
              onClick={() => {
                if (ply >= total) {
                  setPly(0);
                  setAutoplay(true);
                } else {
                  setAutoplay((current) => !current);
                }
              }}
              aria-label={autoplay ? 'Pause replay' : 'Play replay'}
              title={autoplay ? 'Pause' : 'Watch the game from here'}
            >
              {autoplay ? <Pause size={15} /> : <Play size={15} />}
            </button>
            <button
              type="button"
              className="replay-btn"
              onClick={() => {
                setAutoplay(false);
                setPly((current) => Math.min(total, current + 1));
              }}
              disabled={ply >= total}
              aria-label="Next move"
              title="Next move"
            >
              <ChevronRight size={16} />
            </button>
            <button
              type="button"
              className="replay-btn"
              onClick={() => {
                setAutoplay(false);
                setPly(total);
              }}
              disabled={ply >= total}
              aria-label="Last position"
              title="Last position"
            >
              <SkipForward size={15} />
            </button>
            <span className="replay-hint">Use ← and → on your keyboard</span>
          </div>

          {ply === 0 ? (
            <div className="review-move-card start">
              <span className="card-kicker">Starting position</span>
              <p>
                {opening
                  ? `This game started as ${opening.name}. Pick a move from the list to see its rating.`
                  : 'Pick a move from the list to see its rating.'}
              </p>
            </div>
          ) : selected ? (
            <div
              className={`review-move-card verdict-${selected.verdict === 'unavailable' ? 'pending' : selected.verdict}`}
            >
              <div className="review-move-head">
                <div className="review-move-title">
                  <span className="card-kicker">
                    Move {selected.record.moveNumber} ·{' '}
                    {selected.record.actor === 'you' ? 'You' : 'Doppelgänger'} ·{' '}
                    {COLOR_NAME[selected.record.color]}
                  </span>
                  <div className="review-move-san">
                    <strong>{selected.record.san}</strong>
                    {selected.verdict === 'unavailable' ? (
                      <span className="verdict-pill pending">
                        {stillAnalysing ? (
                          <>
                            <span className="spinner-dot" /> Checking
                          </>
                        ) : (
                          'Not rated'
                        )}
                      </span>
                    ) : (
                      <span className={`verdict-pill ${selected.verdict}`}>
                        {VERDICT_META[selected.verdict].label}
                      </span>
                    )}
                  </div>
                </div>
                {selected.verdict !== 'unavailable' && (
                  <div className="review-move-figures">
                    <span className="review-figure">
                      <em>Accuracy</em>
                      <strong>{Math.round(selected.accuracy)}%</strong>
                    </span>
                    <span className="review-figure">
                      <em>After move</em>
                      <strong>
                        {selected.evalAfter
                          ? formatWhiteEval(selected.evalAfter, selected.record.color === 'w' ? 'b' : 'w')
                          : '—'}
                      </strong>
                    </span>
                  </div>
                )}
              </div>
              <p className="review-move-reason">
                {selected.verdict === 'unavailable'
                  ? 'Stockfish is checking this move…'
                  : selected.reason}
              </p>
              {selected.verdict !== 'unavailable' && selected.bestSan && selected.bestSan !== selected.record.san && (
                <p className="review-move-best">
                  Stockfish preferred <strong>{selected.bestSan}</strong>.
                </p>
              )}
            </div>
          ) : null}
        </section>

        <aside className="review-side">
          <section className="card opening-card" aria-label="Opening">
            <span className="card-kicker">Opening</span>
            {opening ? (
              <>
                <div className="opening-line">
                  <strong>{opening.name}</strong>
                  <span className="opening-eco">{opening.eco}</span>
                </div>
                {opening.inBook && opening.next.length > 0 ? (
                  <p className="micro-copy">
                    Book moves still possible: {opening.next.map((next) => next.san).join(', ')}.
                  </p>
                ) : opening.inBook ? (
                  <p className="micro-copy">This is the end of the book line.</p>
                ) : (
                  <p className="micro-copy">The game left the book after this opening.</p>
                )}
              </>
            ) : (
              <>
                <div className="opening-line">
                  <strong>Unnamed opening</strong>
                </div>
                <p className="micro-copy">This line is not in the built-in opening book.</p>
              </>
            )}
          </section>

          <section className="card summary-card" aria-label="Game summary">
            <span className="card-kicker">Accuracy summary</span>
            {(
              [
                { key: 'you', name: 'You', summary: summaries.you },
                { key: 'ai', name: 'Doppelgänger', summary: summaries.ai },
              ] as const
            ).map(({ key, name, summary }) => (
              <div className="summary-row" key={key}>
                <div className="summary-top">
                  <strong>{name}</strong>
                  <span className="summary-accuracy">
                    {summary.accuracy !== null ? `${Math.round(summary.accuracy)}%` : '—'}
                  </span>
                </div>
                {summary.graded === 0 ? (
                  <span className="summary-empty">
                    {stillAnalysing ? 'Waiting for Stockfish…' : 'No rated moves'}
                  </span>
                ) : (
                  <div className="summary-chips">
                    {VERDICT_ORDER.filter((verdict) => summary.counts[verdict] > 0).map(
                      (verdict) => (
                        <span className={`summary-chip verdict-${verdict}`} key={verdict}>
                          {VERDICT_META[verdict].label}
                          <em>{summary.counts[verdict]}</em>
                        </span>
                      ),
                    )}
                  </div>
                )}
              </div>
            ))}
          </section>

          <section className="card movelist-card" aria-label="All moves">
            <div className="row-between">
              <span className="card-kicker">Move by move</span>
              <span className="movelist-hint">Click a move to jump to it</span>
            </div>
            <div className="review-moves">
              {Array.from({ length: Math.ceil(total / 2) }, (_, row) => {
                const whiteIndex = row * 2;
                const whiteMove = moves[whiteIndex];
                const blackMove = moves[whiteIndex + 1];
                return (
                  <div className="review-move-pair" key={row}>
                    <span className="move-no">{row + 1}.</span>
                    {[whiteMove, blackMove].map((move, slot) => {
                      if (!move) {
                        return <span className="review-move-cell empty" key={`empty-${slot}`} />;
                      }
                      const index = whiteIndex + slot;
                      const item = reviewed[index];
                      const verdict = item?.verdict ?? 'unavailable';
                      const isActive = ply === index + 1;
                      return (
                        <button
                          key={move.id}
                          type="button"
                          ref={isActive ? activeCellRef : undefined}
                          className={`review-move-cell ${move.actor} verdict-${verdict} ${isActive ? 'active' : ''}`}
                          onClick={() => {
                            setAutoplay(false);
                            setPly(index + 1);
                          }}
                          aria-current={isActive ? 'true' : undefined}
                        >
                          <span className="review-san">{move.san}</span>
                          <span className={`review-tag ${verdict}`}>{verdictTag(verdict)}</span>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
