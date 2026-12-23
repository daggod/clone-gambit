import { useEffect, useMemo, useRef } from 'react';
import { Copy, Cpu, Sparkles } from 'lucide-react';
import type { MoveRecord, GameResult } from '../lib/game';
import { VERDICT_META } from '../lib/analysis';
import {
  formatNodes,
  formatWhiteEval,
  pvToLine,
  summarizeEval,
  winProbabilityWhite,
  type EngineStatus,
  type LiveAnalysis,
} from '../lib/stockfish';

interface ReviewPanelProps {
  moves: MoveRecord[];
  live: LiveAnalysis | null;
  engineStatus: EngineStatus;
  engineError: string | null;
  result: GameResult | null;
  /** False hides the evaluation, ratings and accuracy for the match. */
  showEval: boolean;
  onCopyPgn: () => void;
}

function summaryText(live: LiveAnalysis | null, engineStatus: EngineStatus, result: GameResult | null): string {
  if (!live) {
    if (engineStatus === 'loading') return 'Loading Stockfish in your browser…';
    if (engineStatus === 'error') return 'Stockfish is not available.';
    return 'Make a move. Stockfish will review it.';
  }
  if (result?.type === 'resign') return 'You resigned the game.';
  return summarizeEval(live.score, live.turn, Boolean(result));
}

function engineLabel(engineStatus: EngineStatus): string {
  if (engineStatus === 'loading') return 'Loading Stockfish';
  if (engineStatus === 'error') return 'Engine offline';
  return 'Stockfish 19 · Lite';
}

export function ReviewPanel({
  moves,
  live,
  engineStatus,
  engineError,
  result,
  showEval,
  onCopyPgn,
}: ReviewPanelProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const userMoves = useMemo(() => moves.filter((move) => move.actor === 'you'), [moves]);
  const lastUserMove = userMoves[userMoves.length - 1];
  const graded = useMemo(
    () => userMoves.filter((move) => move.verdict && move.verdict !== 'unavailable'),
    [userMoves],
  );

  const accuracy = graded.length
    ? graded.reduce((sum, move) => sum + (move.accuracy ?? 0), 0) / graded.length
    : null;

  const reviewCounts = useMemo(() => {
    const counts = { inaccuracy: 0, mistake: 0, miss: 0, blunder: 0 };
    graded.forEach((move) => {
      if (
        move.verdict === 'inaccuracy' ||
        move.verdict === 'mistake' ||
        move.verdict === 'miss' ||
        move.verdict === 'blunder'
      ) {
        counts[move.verdict] += 1;
      }
    });
    return counts;
  }, [graded]);

  useEffect(() => {
    const element = scrollRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [moves.length]);

  const share = live ? winProbabilityWhite(live.score, live.turn) : 0.5;
  const evalLabel = live ? formatWhiteEval(live.score, live.turn) : '—';
  const pvLine = live ? pvToLine(live.fen, live.pv, 8) : '';
  const isPending = engineStatus === 'loading' || (Boolean(live) && live?.depth === 0 && !result);

  const issueParts: string[] = [];
  if (reviewCounts.blunder > 0) {
    issueParts.push(`${reviewCounts.blunder} ${reviewCounts.blunder === 1 ? 'blunder' : 'blunders'}`);
  }
  if (reviewCounts.mistake > 0) {
    issueParts.push(`${reviewCounts.mistake} ${reviewCounts.mistake === 1 ? 'mistake' : 'mistakes'}`);
  }
  if (reviewCounts.miss > 0) {
    issueParts.push(`${reviewCounts.miss} ${reviewCounts.miss === 1 ? 'miss' : 'misses'}`);
  }
  if (reviewCounts.inaccuracy > 0) {
    issueParts.push(`${reviewCounts.inaccuracy} ${reviewCounts.inaccuracy === 1 ? 'inaccuracy' : 'inaccuracies'}`);
  }

  const metaText = engineStatus === 'ready' && live
    ? `${live.depth > 0 ? `Depth ${live.depth}` : 'Stockfish 19 Lite'} · ${formatNodes(live.nodes)}`
    : engineStatus === 'ready'
      ? 'Runs locally in your browser'
      : engineLabel(engineStatus);

  return (
    <aside className="card review-panel" aria-label="Stockfish review">
      <div className="panel-head">
        <div>
          <span className="card-kicker">Stockfish review</span>
          <h2 className="card-title">Your coach, move by move</h2>
        </div>
        <span className={`engine-pill ${engineStatus}`} title={engineError ?? undefined}>
          <span className="engine-dot" />
          {engineLabel(engineStatus)}
        </span>
      </div>

      {engineStatus === 'error' && (
        <div className="engine-error" role="alert">
          <strong>Stockfish could not load.</strong>
          <span>{engineError ?? 'The engine files did not start.'} You can still play; move grading is paused.</span>
        </div>
      )}

      <section className="eval-section" aria-label="Position evaluation">
        {showEval ? (
          <>
            <div className="eval-top">
              <div>
                <div className="eval-value">{evalLabel}</div>
                <p className="eval-summary">{summaryText(live, engineStatus, result)}</p>
              </div>
              <div className="eval-icon" aria-hidden="true"><Cpu size={20} /></div>
            </div>

            <div
              className={`eval-track ${isPending ? 'is-pending' : ''}`}
              role="img"
              aria-label={`White has ${Math.round(share * 100)} percent of the evaluation`}
            >
              <div className="eval-track-fill" style={{ width: `${share * 100}%` }} />
              <span className="eval-track-mid" />
            </div>
            <div className="eval-ends">
              <span>White</span>
              <span>Black</span>
            </div>

            {pvLine && (
              <div className="pv-line">
                <span className="mini-label">Best line</span>
                <p>{pvLine}</p>
              </div>
            )}
          </>
        ) : (
          <div className="eval-top">
            <div>
              <div className="eval-value hidden-value">Hidden</div>
              <p className="eval-summary">
                Stockfish rating is hidden for this match. Select <strong>Show rating</strong> under the
                board to see it again.
              </p>
            </div>
            <div className="eval-icon hidden-icon" aria-hidden="true"><Cpu size={20} /></div>
          </div>
        )}

        <div className="engine-meta">
          <span>{metaText}</span>
          {engineStatus === 'ready' && showEval && <span className="meta-live"><span className="live-dot" /> Live</span>}
        </div>
      </section>

      <section className="feedback-section" aria-label="Feedback on your last move">
        {!lastUserMove ? (
          <div className="feedback-placeholder">
            <span className="feedback-icon"><Sparkles size={17} /></span>
            <div>
              <strong>No moves to grade yet</strong>
              <p>After each move you make, Stockfish shows the best line and how much you gave up.</p>
            </div>
          </div>
        ) : !showEval ? (
          <div className="feedback-card hidden-feedback">
            <div className="feedback-top">
              <span className="card-kicker">Your last move</span>
              <span className="verdict-pill pending">Hidden</span>
            </div>
            <div className="feedback-move"><span>{lastUserMove.san}</span></div>
            <p>Your move rating is hidden for this match. Select Show rating to see it.</p>
          </div>
        ) : lastUserMove.verdict === undefined ? (
          <div className="feedback-card is-loading" aria-live="polite">
            <div className="feedback-top">
              <span className="card-kicker">Your last move</span>
              <span className="verdict-pill pending"><span className="spinner-dot" /> Reviewing</span>
            </div>
            <div className="feedback-move"><span>{lastUserMove.san}</span></div>
            <p>Stockfish is checking your move and the position it leaves.</p>
          </div>
        ) : lastUserMove.verdict === 'unavailable' ? (
          <div className="feedback-card unavailable">
            <div className="feedback-top">
              <span className="card-kicker">Your last move</span>
              <span className="verdict-pill unavailable">Not rated</span>
            </div>
            <div className="feedback-move"><span>{lastUserMove.san}</span></div>
            <p>Stockfish could not rate this move. The game can continue.</p>
          </div>
        ) : (
          <div className={`feedback-card verdict-${lastUserMove.verdict}`} aria-live="polite">
            <div className="feedback-top">
              <span className="card-kicker">Your last move</span>
              <span className={`verdict-pill ${lastUserMove.verdict}`}>
                {VERDICT_META[lastUserMove.verdict].label}
              </span>
            </div>
            <div className="feedback-move">
              <span>{lastUserMove.san}</span>
              <span className="feedback-acc">{Math.round(lastUserMove.accuracy ?? 0)}% accuracy</span>
            </div>
            <p>
              {lastUserMove.reason ??
                (lastUserMove.verdict === 'best'
                  ? 'This was Stockfish’s top choice.'
                  : lastUserMove.bestSan
                    ? `Stockfish preferred ${lastUserMove.bestSan}. You gave up ${Math.round((lastUserMove.loss ?? 0) * 100)}% of your winning chances.`
                    : `You gave up ${Math.round((lastUserMove.loss ?? 0) * 100)}% of your winning chances.`)}
              {lastUserMove.verdict !== 'best' &&
                lastUserMove.verdict !== 'book' &&
                lastUserMove.bestSan &&
                lastUserMove.bestSan !== lastUserMove.san && (
                  <> Stockfish preferred {lastUserMove.bestSan}.</>
                )}
            </p>
          </div>
        )}
      </section>

      <section className="log-section" aria-label="Move log">
        <div className="log-head">
          <div>
            <span className="card-kicker">Move log</span>
            <div className="log-stats">
              {!showEval ? (
                <span>Ratings are hidden for this match.</span>
              ) : accuracy !== null ? (
                <>
                  <strong>{Math.round(accuracy)}% accuracy</strong>
                  <span>{issueParts.length > 0 ? issueParts.join(' · ') : 'No mistakes so far'}</span>
                </>
              ) : (
                <span>Your graded moves and the AI replies appear here.</span>
              )}
            </div>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onCopyPgn}
            disabled={moves.length === 0}
            title="Copy this game as PGN"
            aria-label="Copy this game as PGN"
          >
            <Copy size={15} />
          </button>
        </div>

        {moves.length === 0 ? (
          <div className="log-empty">
            <span className="log-empty-line" />
            <p>1. Your move…</p>
          </div>
        ) : (
          <div className="moves-scroll" ref={scrollRef}>
            {moves.map((move) => {
              const hidden = !showEval;
              const tag =
                hidden
                  ? '—'
                  : move.actor === 'ai'
                    ? 'AI'
                    : move.verdict === 'unavailable'
                      ? 'Not rated'
                      : move.verdict
                        ? VERDICT_META[move.verdict].label
                        : 'Reviewing';
              const tagClass =
                hidden
                  ? 'pending'
                  : move.actor === 'ai'
                    ? 'ai'
                    : move.verdict === 'unavailable'
                      ? 'unavailable'
                      : move.verdict ?? 'pending';
              const evalText = hidden
                ? '—'
                : move.evalAfter
                  ? formatWhiteEval(move.evalAfter.score, move.evalAfter.turn)
                  : '…';
              return (
                <div className={`move-row ${move.actor} ${tagClass}`} key={move.id}>
                  <span className="move-no">{move.color === 'w' ? `${move.moveNumber}.` : ''}</span>
                  <span className="move-actor">{move.actor === 'you' ? 'You' : 'AI'}</span>
                  <span className="move-san">{move.san}</span>
                  <span className={`move-tag ${tagClass}`}>{tag}</span>
                  <span className="move-eval">{evalText}</span>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </aside>
  );
}
