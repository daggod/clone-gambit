import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Trash2,
} from 'lucide-react';
import { COLOR_NAME, type Actor } from '../lib/game';
import {
  formatGameDate,
  savedOutcome,
  savedScore,
  type SavedGame,
} from '../lib/history';
import { VERDICT_META, type Verdict } from '../lib/analysis';
import { StockfishClient } from '../lib/stockfish';
import {
  analyzePositions,
  rateMoves,
  replayMoves as rebuildMoves,
  type EvalMap,
} from '../lib/review';
import { ReplayBoard } from './ReplayBoard';

const AUTOPLAY_MS = 900;

interface HistoryTabProps {
  games: SavedGame[];
  onDelete: (id: string) => void;
  onClear: () => void;
  /** Gives the worked-out ratings of every move to the saved game. */
  onRated: (id: string, verdicts: (Verdict | 'unavailable')[]) => void;
  onBackToGame: () => void;
}

interface ReplayMoveView {
  san: string;
  color: 'w' | 'b';
  actor: Actor;
  verdict: Verdict | null;
  pending: boolean;
}

function tagText(move: ReplayMoveView): string {
  if (move.verdict) return VERDICT_META[move.verdict].label;
  return move.pending ? '…' : '—';
}

function tagClass(move: ReplayMoveView): string {
  if (move.verdict) return move.verdict;
  return move.pending ? 'pending' : 'unavailable';
}

export function HistoryTab({
  games,
  onDelete,
  onClear,
  onRated,
  onBackToGame,
}: HistoryTabProps) {
  const [selectedId, setSelectedId] = useState<string | null>(games[0]?.id ?? null);
  const [ply, setPly] = useState(() => games[0]?.moves.length ?? 0);
  const [autoplay, setAutoplay] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [evals, setEvals] = useState<EvalMap | null>(null);
  const [ratingState, setRatingState] = useState<'idle' | 'rating' | 'done' | 'error'>('idle');
  const activeRowRef = useRef<HTMLButtonElement | null>(null);

  const selected = useMemo(
    () => games.find((game) => game.id === selectedId) ?? null,
    [games, selectedId],
  );

  // Rebuild the game from its moves when a saved game has no rating for some move.
  const inputs = useMemo(
    () => (selected ? rebuildMoves(selected.moves) : null),
    [selected],
  );
  const needsRating = useMemo(
    () =>
      Boolean(
        selected &&
          selected.moves.some((move) => !move.verdict || move.verdict === 'unavailable'),
      ),
    [selected],
  );

  useEffect(() => {
    setEvals(null);
    setRatingState('idle');
    if (!selected || !inputs || inputs.length === 0 || !needsRating) return;
    let cancelled = false;
    setRatingState('rating');
    const client = new StockfishClient(() => undefined);
    analyzePositions(
      inputs,
      client,
      () => undefined,
      () => cancelled,
      (next) => {
        if (!cancelled) setEvals(next);
      },
    )
      .then(() => {
        if (!cancelled) setRatingState('done');
      })
      .catch(() => {
        if (!cancelled) setRatingState('error');
      });
    return () => {
      cancelled = true;
      client.dispose();
    };
  }, [selected, inputs, needsRating]);

  const rated = useMemo(() => {
    if (!inputs || !evals) return null;
    return rateMoves(inputs, evals);
  }, [inputs, evals]);

  // Keep the new ratings, so the next visit shows them at once.
  const onRatedRef = useRef(onRated);
  onRatedRef.current = onRated;
  const reportedRef = useRef('');
  useEffect(() => {
    if (!selected || !rated || ratingState !== 'done') return;
    const verdicts = rated.map((item) => item.verdict);
    if (!verdicts.some((verdict) => verdict !== 'unavailable')) return;
    const key = `${selected.id}:${verdicts.join(',')}`;
    if (reportedRef.current === key) return;
    reportedRef.current = key;
    onRatedRef.current(selected.id, verdicts);
  }, [selected, rated, ratingState]);

  const replayMoves: ReplayMoveView[] = useMemo(
    () =>
      selected
        ? selected.moves.map((move, index) => {
            const fresh = rated?.[index]?.verdict;
            const stored =
              move.verdict && move.verdict !== 'unavailable' ? move.verdict : null;
            const verdict = fresh && fresh !== 'unavailable' ? fresh : stored;
            return {
              san: move.san,
              color: move.color,
              actor: move.actor,
              verdict,
              pending: !verdict && needsRating && inputs !== null && ratingState !== 'error',
            };
          })
        : [],
    [selected, rated, needsRating, inputs, ratingState],
  );
  const sans = useMemo(() => replayMoves.map((move) => move.san), [replayMoves]);
  const total = replayMoves.length;

  // Keep the selection valid when a game is deleted.
  useEffect(() => {
    if (selectedId && games.some((game) => game.id === selectedId)) return;
    const next = games[0] ?? null;
    setSelectedId(next?.id ?? null);
    setPly(next?.moves.length ?? 0);
    setAutoplay(false);
  }, [games, selectedId]);

  useEffect(() => {
    if (!autoplay) return;
    if (!selected || ply >= total) {
      setAutoplay(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setPly((current) => Math.min(total, current + 1));
    }, AUTOPLAY_MS);
    return () => window.clearTimeout(timer);
  }, [autoplay, ply, total, selected]);

  useEffect(() => {
    if (!selected) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        setAutoplay(false);
        setPly((current) => Math.max(0, current - 1));
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        setAutoplay(false);
        setPly((current) => Math.min(total, current + 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selected, total]);

  useEffect(() => {
    activeRowRef.current?.scrollIntoView({ block: 'nearest' });
  }, [ply, selectedId]);

  const watch = (game: SavedGame) => {
    if (game.id === selectedId) {
      setPly(0);
    } else {
      setSelectedId(game.id);
      setPly(0);
    }
    setAutoplay(true);
  };

  const clearAll = () => {
    setConfirmClear(false);
    setSelectedId(null);
    setPly(0);
    setAutoplay(false);
    onClear();
  };

  const currentMove = ply > 0 ? replayMoves[ply - 1] ?? null : null;

  return (
    <div className="tab-page">
      <div className="tab-head">
        <div>
          <span className="card-kicker">History</span>
          <h2 className="tab-title">Your past games</h2>
          <p className="tab-copy">
            Games are saved in this browser only. Pick a game to watch it again, move by move.
          </p>
        </div>
        <div className="tab-head-actions">
          {games.length > 0 &&
            (confirmClear ? (
              <>
                <button type="button" className="btn btn-danger-ghost" onClick={clearAll}>
                  Yes, delete all
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setConfirmClear(false)}
                >
                  Keep them
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setConfirmClear(true)}
              >
                <Trash2 size={15} />
                Clear history
              </button>
            ))}
          <button type="button" className="btn btn-ghost" onClick={onBackToGame}>
            <ArrowLeft size={15} />
            Back to game
          </button>
        </div>
      </div>

      {games.length === 0 ? (
        <div className="card tab-empty">
          <strong>No saved games yet</strong>
          <p>
            Play a game in the Play tab. It is saved here after your first move, and you can watch
            it again later.
          </p>
        </div>
      ) : (
        <div className="history-layout">
          <aside className="card history-list" aria-label="Saved games">
            <div className="row-between history-list-head">
              <span className="card-kicker">Saved games</span>
              <span className="history-count">{games.length}</span>
            </div>
            <div className="history-items">
              {games.map((game) => {
                const active = game.id === selectedId;
                return (
                  <div className={`history-item ${active ? 'active' : ''}`} key={game.id}>
                    <button
                      type="button"
                      className="history-open"
                      onClick={() => watch(game)}
                      aria-pressed={active}
                    >
                      <div className="history-top">
                        <strong>{savedOutcome(game)}</strong>
                        <span className="history-score">{savedScore(game) ?? 'In progress'}</span>
                      </div>
                      <span className="history-meta">
                        <span className="history-color">
                          <span
                            className={`tab-dot ${game.playerColor === 'w' ? 'dot-white' : 'dot-black'}`}
                          />
                          You are {COLOR_NAME[game.playerColor]}
                        </span>
                        <span>·</span>
                        <span>
                          {Math.ceil(game.plies / 2)} {Math.ceil(game.plies / 2) === 1 ? 'move' : 'moves'}
                        </span>
                        {game.accuracy !== null && (
                          <>
                            <span>·</span>
                            <span>{Math.round(game.accuracy)}% accuracy</span>
                          </>
                        )}
                      </span>
                      <span className="history-meta">
                        {game.opening ? `${game.opening.name} (${game.opening.eco})` : 'Unknown opening'}
                      </span>
                      <span className="history-meta faint">{formatGameDate(game.updatedAt)}</span>
                    </button>
                    <button
                      type="button"
                      className="icon-btn history-delete"
                      onClick={() => onDelete(game.id)}
                      aria-label="Delete this game"
                      title="Delete this game"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                );
              })}
            </div>
          </aside>

          <section className="card replay-card" aria-label="Watch a saved game">
            {selected && (
              <>
                <div className="replay-topline">
                  <span className="card-kicker">
                    {savedOutcome(selected)} · {savedScore(selected) ?? 'In progress'}
                  </span>
                  <span className="replay-side">
                    {ply === 0
                      ? 'Starting position'
                      : `Move ${ply} of ${total} · ${COLOR_NAME[currentMove?.color ?? selected.playerColor]} played ${currentMove?.san ?? ''}`}
                  </span>
                </div>

                {ratingState === 'rating' && (
                  <p className="micro-copy history-rating-note">
                    Stockfish is rating the moves for both players…
                  </p>
                )}
                {ratingState === 'error' && (
                  <p className="micro-copy history-rating-note">
                    Stockfish could not load. Moves without a saved rating show —.
                  </p>
                )}

                <ReplayBoard
                  sans={sans}
                  ply={ply}
                  orientation={selected.playerColor}
                  showEval={false}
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
                    aria-label={autoplay ? 'Pause replay' : 'Watch the game'}
                    title={autoplay ? 'Pause' : 'Watch the game'}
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
                  {currentMove && (
                    <span className={`review-tag ${tagClass(currentMove)}`}>
                      {currentMove.actor === 'you' ? 'You' : 'Doppelgänger'} · {tagText(currentMove)}
                    </span>
                  )}
                </div>

                <div className="history-moves">
                  {Array.from({ length: Math.ceil(total / 2) }, (_, row) => {
                    const whiteIndex = row * 2;
                    const whiteMove = replayMoves[whiteIndex];
                    const blackMove = replayMoves[whiteIndex + 1];
                    return (
                      <div className="review-move-pair" key={row}>
                        <span className="move-no">{row + 1}.</span>
                        {[whiteMove, blackMove].map((move, slot) => {
                          if (!move) {
                            return (
                              <span className="review-move-cell empty" key={`empty-${slot}`} />
                            );
                          }
                          const index = whiteIndex + slot;
                          const isActive = ply === index + 1;
                          return (
                            <button
                              key={`${index}-${move.san}`}
                              type="button"
                              ref={isActive ? activeRowRef : undefined}
                              className={`review-move-cell ${move.actor} verdict-${move.verdict ?? (move.pending ? 'pending' : 'unavailable')} ${isActive ? 'active' : ''}`}
                              onClick={() => {
                                setAutoplay(false);
                                setPly(index + 1);
                              }}
                              aria-current={isActive ? 'true' : undefined}
                            >
                              <span className="review-san">{move.san}</span>
                              <span className={`review-tag ${tagClass(move)}`}>
                                {tagText(move)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>

                {selected.opening && (
                  <p className="micro-copy history-opening">
                    Opening: {selected.opening.name} ({selected.opening.eco}). Saved{' '}
                    {formatGameDate(selected.updatedAt)}.
                  </p>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
