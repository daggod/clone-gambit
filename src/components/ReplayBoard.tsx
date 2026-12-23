import { useMemo } from 'react';
import { Chess } from 'chess.js';
import type { Color } from '../lib/style';
import { Board } from './Board';

interface ReplayBoardProps {
  /** Starting FEN. Defaults to the standard chess start position. */
  startFen?: string;
  /** SAN moves from the start of the game. */
  sans: string[];
  /** How many moves are shown on the board. */
  ply: number;
  orientation: Color;
  showEval: boolean;
  evalShare?: number;
  evalLabel?: string;
  evalPending?: boolean;
}

/** A read-only board for watching a game move by move. */
export function ReplayBoard({
  startFen,
  sans,
  ply,
  orientation,
  showEval,
  evalShare = 0.5,
  evalLabel = '—',
  evalPending = false,
}: ReplayBoardProps) {
  const { fen, lastMove } = useMemo(() => {
    const game = new Chess(startFen);
    let last: { from: string; to: string } | null = null;
    const count = Math.max(0, Math.min(ply, sans.length));
    for (let index = 0; index < count; index += 1) {
      try {
        const move = game.move(sans[index]);
        last = { from: move.from, to: move.to };
      } catch {
        break;
      }
    }
    return { fen: game.fen(), lastMove: last };
  }, [startFen, sans, ply]);

  return (
    <Board
      fen={fen}
      orientation={orientation}
      playerColor={orientation}
      interactive={false}
      selected={null}
      targets={[]}
      lastMove={lastMove}
      evalWhiteShare={evalShare}
      evalLabel={evalLabel}
      evalPending={evalPending}
      showEval={showEval}
      onSquareClick={() => undefined}
      onDragStartSquare={() => undefined}
      onDropMove={() => undefined}
    />
  );
}
