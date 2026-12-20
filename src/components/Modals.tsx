import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Check, Sparkles, Upload, X } from 'lucide-react';
import type { Color, ImportResult } from '../lib/style';
import type { GameResult } from '../lib/game';
import { resultDetail, resultTitle, pieceSrc } from '../lib/game';

interface ModalShellProps {
  children: ReactNode;
  onClose: () => void;
  label: string;
  className?: string;
}

function ModalShell({ children, onClose, label, className = '' }: ModalShellProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={`modal ${className}`} role="dialog" aria-modal="true" aria-label={label}>
        {children}
      </div>
    </div>
  );
}

export const EXAMPLE_PGN = `[Event "Example: Closed Ruy Lopez"]
[White "You"]
[Black "Study partner"]
[Result "*"]

1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7
6. Re1 b5 7. Bb3 d6 8. c3 O-O 9. h3 Nb8 10. d4 Nbd7 *`;

interface PgnModalProps {
  onClose: () => void;
  onImport: (pgn: string) => ImportResult;
}

export function PgnModal({ onClose, onImport }: PgnModalProps) {
  const [text, setText] = useState('');
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!text.trim()) {
      setError('Paste a PGN game first.');
      setResult(null);
      return;
    }
    const next = onImport(text);
    setResult(next);
    if (next.moves === 0) {
      setError(next.errors[0] ?? 'That PGN could not be read.');
    } else {
      setError(null);
    }
  };

  const useExample = () => {
    setText(EXAMPLE_PGN);
    setResult(null);
    setError(null);
  };

  return (
    <ModalShell onClose={onClose} label="Teach your clone with a PGN" className="modal-wide">
      <div className="modal-head">
        <div>
          <span className="card-kicker">Teach your clone</span>
          <h2 className="modal-title">Import games from PGN</h2>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
          <X size={18} />
        </button>
      </div>

      <p className="modal-copy">
        Paste one game or many games from Chess.com, Lichess, or any chess app. Your White and Black
        moves are learned separately and stay on this device.
      </p>

      <form onSubmit={submit}>
        <label className="sr-only" htmlFor="pgn-text">PGN games</label>
        <textarea
          id="pgn-text"
          className="pgn-input"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setResult(null);
            setError(null);
          }}
          placeholder={'[Event "My game"]\n1. e4 e5 2. Nf3 Nc6 ...'}
          rows={8}
          spellCheck={false}
          autoFocus
        />

        {error && <p className="form-error" role="alert">{error}</p>}
        {result && result.moves > 0 && (
          <div className="import-result" role="status">
            <span className="import-check"><Check size={15} /></span>
            <div>
              <strong>
                Learned {result.moves} {result.moves === 1 ? 'move' : 'moves'} from {result.games}{' '}
                {result.games === 1 ? 'game' : 'games'}.
              </strong>
              {result.failed > 0 && (
                <span>{result.failed} {result.failed === 1 ? 'game' : 'games'} could not be read.</span>
              )}
            </div>
          </div>
        )}

        <div className="modal-actions modal-actions-split">
          <button type="button" className="text-link" onClick={useExample}>
            Use an example
          </button>
          <div className="modal-action-group">
            {result && result.moves > 0 && (
              <button type="button" className="btn btn-ghost" onClick={onClose}>Done</button>
            )}
            <button type="submit" className="btn btn-primary">
              <Upload size={16} />
              Learn these games
            </button>
          </div>
        </div>
      </form>
    </ModalShell>
  );
}

interface HowModalProps {
  onClose: () => void;
  onOpenImport: () => void;
}

export function HowModal({ onClose, onOpenImport }: HowModalProps) {
  return (
    <ModalShell onClose={onClose} label="How your clone learns" className="modal-medium">
      <div className="modal-head">
        <div>
          <span className="card-kicker">Under the hood</span>
          <h2 className="modal-title">How your clone learns</h2>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
          <X size={18} />
        </button>
      </div>

      <div className="how-list">
        <div className="how-item">
          <span className="how-num">1</span>
          <div>
            <strong>It watches your moves.</strong>
            <p>Every move you play is saved under your color: White moves train your White style; Black moves train your Black style.</p>
          </div>
        </div>
        <div className="how-item">
          <span className="how-num">2</span>
          <div>
            <strong>It builds a style memory.</strong>
            <p>The clone remembers exact positions you have played, your usual opening moves, and how often you capture, check, and castle.</p>
          </div>
        </div>
        <div className="how-item">
          <span className="how-num">3</span>
          <div>
            <strong>It plays your opposite side.</strong>
            <p>When you play White, it plays Black with your Black style. When you play Black, it plays White with your White style. Clone fidelity decides how closely it follows your habits.</p>
          </div>
        </div>
        <div className="how-item">
          <span className="how-num">4</span>
          <div>
            <strong>Stockfish checks the game.</strong>
            <p>Stockfish 19 Lite runs separately in your browser. It gives the evaluation, the best line, and a grade for every move you make.</p>
          </div>
        </div>
      </div>

      <div className="how-note">
        <Sparkles size={15} />
        <p>Everything stays in this browser. No account and no cloud. Import PGN games to teach both styles faster.</p>
      </div>

      <div className="modal-actions">
        <button type="button" className="btn btn-ghost" onClick={onClose}>Back to the board</button>
        <button type="button" className="btn btn-primary" onClick={onOpenImport}>
          <Upload size={16} />
          Import a PGN
        </button>
      </div>
    </ModalShell>
  );
}

interface PromotionModalProps {
  color: Color;
  onPick: (piece: 'q' | 'r' | 'b' | 'n') => void;
  onCancel: () => void;
}

export function PromotionModal({ color, onPick, onCancel }: PromotionModalProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  const choices: { type: 'q' | 'r' | 'b' | 'n'; name: string }[] = [
    { type: 'q', name: 'Queen' },
    { type: 'r', name: 'Rook' },
    { type: 'b', name: 'Bishop' },
    { type: 'n', name: 'Knight' },
  ];

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div className="modal modal-small" role="dialog" aria-modal="true" aria-label="Choose a promotion piece">
        <div className="modal-head">
          <div>
            <span className="card-kicker">Pawn promotion</span>
            <h2 className="modal-title">Choose your piece</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onCancel} aria-label="Cancel promotion">
            <X size={18} />
          </button>
        </div>
        <div className="promotion-grid">
          {choices.map((choice) => (
            <button
              key={choice.type}
              type="button"
              className="promotion-choice"
              onClick={() => onPick(choice.type)}
            >
              <img src={pieceSrc(color, choice.type)} alt="" />
              <span>{choice.name}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

interface ResultModalProps {
  result: GameResult;
  playerColor: Color;
  onReview: () => void;
  onNewGame: () => void;
}

export function ResultModal({ result, playerColor, onReview, onNewGame }: ResultModalProps) {
  const tone = !result.winner ? 'draw' : result.winner === playerColor ? 'win' : 'loss';
  const score = !result.winner
    ? '½–½'
    : result.winner === 'w'
      ? '1–0'
      : '0–1';

  return (
    <div className="modal-backdrop" role="presentation">
      <div className={`modal modal-result tone-${tone}`} role="dialog" aria-modal="true" aria-label="Game over">
        <div className="result-score">{score}</div>
        <span className="card-kicker">Game over</span>
        <h2 className="result-title">{resultTitle(result, playerColor)}</h2>
        <p className="result-detail">{resultDetail(result, playerColor)}</p>
        <div className="modal-actions modal-actions-center">
          <button type="button" className="btn btn-ghost" onClick={onReview}>Review game</button>
          <button type="button" className="btn btn-primary" onClick={onNewGame}>Play again</button>
        </div>
      </div>
    </div>
  );
}

interface ConfirmModalProps {
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({ title, body, confirmLabel, onConfirm, onCancel }: ConfirmModalProps) {
  return (
    <ModalShell onClose={onCancel} label={title} className="modal-small">
      <div className="modal-head">
        <div>
          <span className="card-kicker">Please confirm</span>
          <h2 className="modal-title">{title}</h2>
        </div>
        <button type="button" className="icon-btn" onClick={onCancel} aria-label="Close">
          <X size={18} />
        </button>
      </div>
      <p className="modal-copy">{body}</p>
      <div className="modal-actions">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>Keep memory</button>
        <button type="button" className="btn btn-danger" onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </ModalShell>
  );
}
