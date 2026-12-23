import { useMemo } from 'react';
import { Chess } from 'chess.js';
import type { Color } from '../lib/style';
import { PIECE_NAMES, pieceSrc } from '../lib/game';

interface BoardProps {
  fen: string;
  orientation: Color;
  playerColor: Color;
  interactive: boolean;
  selected: string | null;
  targets: string[];
  lastMove: { from: string; to: string } | null;
  evalWhiteShare: number;
  evalLabel: string;
  evalPending: boolean;
  /** Set to false to hide the Stockfish evaluation bar. */
  showEval?: boolean;
  onSquareClick: (square: string) => void;
  onDragStartSquare: (square: string) => void;
  onDropMove: (from: string, to: string) => void;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

export function Board({
  fen,
  orientation,
  playerColor,
  interactive,
  selected,
  targets,
  lastMove,
  evalWhiteShare,
  evalLabel,
  evalPending,
  showEval = true,
  onSquareClick,
  onDragStartSquare,
  onDropMove,
}: BoardProps) {
  const { board, turn, checkSquare } = useMemo(() => {
    const chess = new Chess(fen);
    const nextBoard = chess.board();
    const side = chess.turn();
    let kingSquare: string | null = null;

    if (chess.inCheck()) {
      for (const row of nextBoard) {
        for (const piece of row) {
          if (piece && piece.type === 'k' && piece.color === side) {
            kingSquare = piece.square;
          }
        }
      }
    }
    return { board: nextBoard, turn: side, checkSquare: kingSquare };
  }, [fen]);

  const share = Math.max(0, Math.min(1, evalWhiteShare));

  return (
    <div className={`board-stage ${showEval ? '' : 'no-eval'}`}>
      {showEval && (
        <div
          className={`eval-bar ${evalPending ? 'is-pending' : ''}`}
          role="img"
          aria-label={`Evaluation bar. White ${Math.round(share * 100)} percent, Black ${Math.round((1 - share) * 100)} percent. ${evalLabel}`}
          title={`Stockfish evaluation: ${evalLabel}`}
        >
          <div className="eval-fill" style={{ height: `${share * 100}%` }} />
          <span className="eval-mid" />
        </div>
      )}

      <div className="board" role="grid" aria-label="Chess board">
        {Array.from({ length: 64 }, (_, index) => {
          const displayRow = Math.floor(index / 8);
          const displayCol = index % 8;
          const rankIndex = orientation === 'w' ? 7 - displayRow : displayRow;
          const fileIndex = orientation === 'w' ? displayCol : 7 - displayCol;
          const square = `${FILES[fileIndex]}${rankIndex + 1}`;
          const piece = board[7 - rankIndex][fileIndex];
          const isLight = (rankIndex + fileIndex) % 2 === 1;
          const isSelected = selected === square;
          const isTarget = targets.includes(square);
          const isCaptureTarget = isTarget && Boolean(piece);
          const isLast = lastMove ? lastMove.from === square || lastMove.to === square : false;
          const isCheck = checkSquare === square;
          const canDrag = interactive && Boolean(piece) && piece?.color === playerColor && turn === playerColor;
          const canPick = interactive && Boolean(piece) && piece?.color === playerColor && turn === playerColor;

          const classes = [
            'square',
            isLight ? 'light' : 'dark',
            isSelected ? 'selected' : '',
            isLast ? 'last' : '',
            isCheck ? 'in-check' : '',
            isTarget ? 'hint' : '',
            isCaptureTarget ? 'capture' : '',
            canPick ? 'pickable' : '',
          ]
            .filter(Boolean)
            .join(' ');

          const pieceLabel = piece
            ? `${piece.color === 'w' ? 'White' : 'Black'} ${PIECE_NAMES[piece.type]}`
            : 'Empty';

          return (
            <button
              key={square}
              type="button"
              className={classes}
              onClick={() => onSquareClick(square)}
              onDragOver={(event) => {
                if (interactive) event.preventDefault();
              }}
              onDrop={(event) => {
                event.preventDefault();
                const from = event.dataTransfer.getData('text/plain');
                if (from) onDropMove(from, square);
              }}
              aria-label={`${square}: ${pieceLabel}${isTarget ? ', legal move' : ''}`}
              aria-pressed={isSelected}
            >
              {displayCol === 0 && <span className="coord coord-rank">{rankIndex + 1}</span>}
              {displayRow === 7 && <span className="coord coord-file">{FILES[fileIndex]}</span>}
              {piece && (
                <img
                  className={`piece ${canDrag ? 'draggable' : ''}`}
                  src={pieceSrc(piece.color, piece.type)}
                  alt=""
                  draggable={canDrag}
                  onDragStart={(event) => {
                    if (!canDrag) {
                      event.preventDefault();
                      return;
                    }
                    event.dataTransfer.setData('text/plain', square);
                    event.dataTransfer.effectAllowed = 'move';
                    onDragStartSquare(square);
                  }}
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
