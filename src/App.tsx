import { useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Move, type Square } from 'chess.js';
import { Check, Eye, EyeOff, Flag, RefreshCw, Undo2, User } from 'lucide-react';
import { Board } from './components/Board';
import { SidePanel } from './components/SidePanel';
import { ReviewPanel } from './components/ReviewPanel';
import { ReviewTab } from './components/ReviewTab';
import { HistoryTab } from './components/HistoryTab';
import { ConfirmModal, HowModal, PgnModal, PromotionModal, ResultModal } from './components/Modals';
import { chooseAIMove } from './lib/ai';
import { averageAccuracy, classifyMove, terminalAnalysis, type Verdict } from './lib/analysis';
import { detectOpening, isBookMove } from './lib/openings';
import {
  clearHistoryStorage,
  loadHistory,
  removeGame,
  saveHistory,
  upsertGame,
  type SavedGame,
} from './lib/history';
import {
  clearSavedProfile,
  createEmptyProfile,
  forgetSample,
  importPgn,
  loadProfile,
  recordGameStarted,
  recordSample,
  saveProfile,
  styleForColor,
  type Color,
  type ImportResult,
  type MoveSample,
  type Profile,
} from './lib/style';
import {
  StockfishClient,
  uciToSan,
  formatWhiteEval,
  winProbabilityWhite,
  type AnalysisResult,
  type EngineStatus,
  type LiveAnalysis,
} from './lib/stockfish';
import {
  capturedBy,
  capturedPoints,
  COLOR_NAME,
  pieceSrc,
  readOutcome,
  resultTitle,
  type Actor,
  type GameResult,
  type MoveRecord,
  type Phase,
} from './lib/game';

type PromotionPiece = 'q' | 'r' | 'b' | 'n';
type ActiveModal = 'pgn' | 'how' | 'reset' | null;
type AppTab = 'play' | 'review' | 'history';

const FIDELITY_KEY = 'clone-gambit-fidelity';
const SHOW_EVAL_KEY = 'clone-gambit-show-rating';
const PIECE_ORDER: Record<string, number> = { q: 0, r: 1, b: 2, n: 3, p: 4 };

let gameCounter = 0;

function newGameKey(): string {
  gameCounter += 1;
  return `g-${Date.now().toString(36)}-${gameCounter}`;
}

function loadShowEval(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(SHOW_EVAL_KEY) !== '0';
  } catch {
    return true;
  }
}

/** Label a next book move with its move number, for example "3. Nc6" or "3… Nf6". */
function nextSanLabel(san: string, plies: number): string {
  const moveNumber = Math.floor(plies / 2) + 1;
  return plies % 2 === 0 ? `${moveNumber}. ${san}` : `${moveNumber}… ${san}`;
}

function loadFidelity(): number {
  if (typeof window === 'undefined') return 84;
  try {
    const raw = window.localStorage.getItem(FIDELITY_KEY);
    if (raw === null || raw === '') return 84;
    const stored = Number(raw);
    if (Number.isFinite(stored) && stored >= 0 && stored <= 100) return Math.round(stored);
  } catch {
    // Ignore blocked storage.
  }
  return 84;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

interface CapturedTrayProps {
  types: string[];
  color: Color;
  edge: number;
}

function CapturedTray({ types, color, edge }: CapturedTrayProps) {
  if (types.length === 0) return null;
  const sorted = [...types].sort((a, b) => (PIECE_ORDER[a] ?? 9) - (PIECE_ORDER[b] ?? 9));
  return (
    <div className="captured-wrap" aria-label={`Captured pieces. Material edge ${edge > 0 ? `plus ${edge}` : 'even'}.`}>
      <div className="captured-tray" aria-hidden="true">
        {sorted.map((type, index) => (
          <img key={`${type}-${index}`} src={pieceSrc(color, type)} alt="" />
        ))}
      </div>
      {edge > 0 && <span className="material-edge">+{edge}</span>}
    </div>
  );
}

export default function App() {
  const [profile, setProfile] = useState<Profile>(() => loadProfile());
  const profileRef = useRef(profile);

  const [playerColor, setPlayerColor] = useState<Color>('w');
  const playerColorRef = useRef<Color>('w');
  const aiColorRef = useRef<Color>('b');

  const [fidelity, setFidelity] = useState<number>(() => loadFidelity());
  const fidelityRef = useRef(fidelity);

  const gameRef = useRef(new Chess());
  const gameIdRef = useRef(0);
  const [gameId, setGameId] = useState(0);
  const countedGameRef = useRef(false);

  const [tab, setTab] = useState<AppTab>('play');
  const [showEval, setShowEval] = useState<boolean>(() => loadShowEval());
  const [historyGames, setHistoryGames] = useState<SavedGame[]>(() => loadHistory());
  const [gameKey, setGameKey] = useState<string>(() => newGameKey());
  const startedAtRef = useRef(Date.now());

  const [fen, setFen] = useState<string>(gameRef.current.fen());
  const [moves, setMoves] = useState<MoveRecord[]>([]);
  const movesRef = useRef<MoveRecord[]>([]);
  const [phase, setPhase] = useState<Phase>('player');
  const phaseRef = useRef<Phase>('player');
  const [selected, setSelected] = useState<string | null>(null);
  const [targets, setTargets] = useState<string[]>([]);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [promotion, setPromotion] = useState<{ from: string; to: string } | null>(null);
  const [result, setResult] = useState<GameResult | null>(null);
  const [resultDismissed, setResultDismissed] = useState(false);

  const [live, setLive] = useState<LiveAnalysis | null>(null);
  const [engineStatus, setEngineStatus] = useState<EngineStatus>('loading');
  const [engineError, setEngineError] = useState<string | null>(null);

  const engineRef = useRef<StockfishClient | null>(null);
  const engineReadyRef = useRef(false);
  const cacheRef = useRef<Map<string, AnalysisResult>>(new Map());
  const analysisJobRef = useRef(0);
  const recordIdRef = useRef(0);
  const learnedRef = useRef(new Map<number, { color: Color; sample: MoveSample; firstOfGame: boolean }>());

  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const aiColor: Color = playerColor === 'w' ? 'b' : 'w';
  const aiStyle = styleForColor(profile, aiColor);

  function changePhase(next: Phase) {
    phaseRef.current = next;
    setPhase(next);
  }

  function showToast(message: string) {
    setToast(message);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3400);
  }

  function mutateProfile(mutator: (draft: Profile) => void) {
    const draft = profileRef.current;
    mutator(draft);
    const next: Profile = { version: 1, white: draft.white, black: draft.black };
    profileRef.current = next;
    setProfile(next);
    saveProfile(next);
  }

  function patchMove(id: number, patch: Partial<MoveRecord>) {
    const next = movesRef.current.map((move) => (move.id === id ? { ...move, ...patch } : move));
    movesRef.current = next;
    setMoves(next);
  }

  // Start Stockfish once when the page opens.
  useEffect(() => {
    const client = new StockfishClient((status, detail) => {
      setEngineStatus(status);
      if (status === 'ready') {
        engineReadyRef.current = true;
        setEngineError(null);
      }
      if (status === 'error') {
        engineReadyRef.current = false;
        setEngineError(detail ?? 'Stockfish failed to load.');
      }
    });
    engineRef.current = client;
    client.init().catch((error: unknown) => {
      engineReadyRef.current = false;
      setEngineStatus('error');
      setEngineError(error instanceof Error ? error.message : 'Stockfish failed to load.');
    });

    return () => {
      analysisJobRef.current += 1;
      gameIdRef.current += 1;
      client.dispose();
      engineRef.current = null;
      engineReadyRef.current = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  async function analyzeFen(fenToAnalyze: string): Promise<AnalysisResult> {
    const cached = cacheRef.current.get(fenToAnalyze);
    if (cached) return cached;
    const client = engineRef.current;
    if (!client) throw new Error('Stockfish is not ready.');
    // If a move is played while the engine is still loading, wait for it instead of skipping review.
    if (!engineReadyRef.current) await client.init();
    if (!engineReadyRef.current) throw new Error('Stockfish is not ready.');
    const analysis = await client.analyze(fenToAnalyze);
    if (!analysis) throw new Error('Analysis was replaced.');
    cacheRef.current.set(fenToAnalyze, analysis);
    return analysis;
  }

  async function reviewMove(record: MoveRecord, outcome: GameResult | null) {
    const job = ++analysisJobRef.current;
    const isCurrent = () => job === analysisJobRef.current;
    const gameAfter = new Chess(record.fenAfter);
    const turnAfter = gameAfter.turn();

    try {
      const before = await analyzeFen(record.fenBefore);
      if (!isCurrent()) return;

      let after: AnalysisResult;
      if (outcome) {
        after = terminalAnalysis(record.fenAfter) ?? {
          fen: record.fenAfter,
          depth: 0,
          score: { type: 'cp', value: 0 },
          pv: [],
          nodes: 0,
          nps: 0,
          bestMove: null,
        };
      } else {
        after = await analyzeFen(record.fenAfter);
        if (!isCurrent()) return;
      }

      setLive({ ...after, turn: turnAfter });
      const basePatch: Partial<MoveRecord> = {
        evalAfter: after.score ? { score: after.score, turn: turnAfter } : undefined,
      };

      if (record.actor === 'you') {
        const bestUci = before.bestMove ?? before.pv[0] ?? null;
        if (before.score && after.score) {
          const currentMoves = movesRef.current;
          const index = currentMoves.findIndex((move) => move.id === record.id);
          const previous = index > 0 ? currentMoves[index - 1] : null;
          const isRecapture = Boolean(
            previous?.captured && previous.uci.slice(2, 4) === record.uci.slice(2, 4),
          );
          const twoPliesBack = previous
            ? cacheRef.current.get(previous.fenBefore)?.score ?? null
            : null;
          const info = classifyMove({
            color: record.color,
            fenBefore: record.fenBefore,
            fenAfter: record.fenAfter,
            uci: record.uci,
            evalBefore: before.score,
            evalAfter: after.score,
            evalBeforePrevious: twoPliesBack,
            bestUci,
            bookMove: isBookMove(currentMoves.slice(0, index + 1).map((move) => move.san)),
            isRecapture,
          });
          const bestSan = uciToSan(record.fenBefore, bestUci);
          patchMove(record.id, {
            ...basePatch,
            verdict: info.verdict,
            loss: info.loss,
            accuracy: info.accuracy,
            bestSan,
            reason: info.reason,
          });
        } else {
          patchMove(record.id, { ...basePatch, verdict: 'unavailable' });
        }
      } else {
        patchMove(record.id, basePatch);
      }

      changePhase(outcome ? 'over' : record.actor === 'you' ? 'ai' : 'player');
    } catch {
      if (!isCurrent()) return;
      patchMove(record.id, record.actor === 'you' ? { verdict: 'unavailable' } : {});
      changePhase(outcome ? 'over' : record.actor === 'you' ? 'ai' : 'player');
    }
  }

  function playMove(
    request: { from: string; to: string; promotion?: PromotionPiece },
    actor: Actor,
    reason?: string,
  ): boolean {
    const game = gameRef.current;
    let move: Move;
    try {
      move = game.move(request);
    } catch {
      return false;
    }

    // Read the outcome from the live game so threefold repetition keeps its history.
    const outcome = readOutcome(game);
    const moveNumber = Number(move.before.split(' ')[5]) || 1;
    const ply = (moveNumber - 1) * 2 + (move.color === 'w' ? 0 : 1);
    const recordId = ++recordIdRef.current;
    const record: MoveRecord = {
      id: recordId,
      moveNumber,
      color: move.color,
      san: move.san,
      uci: move.lan,
      actor,
      fenBefore: move.before,
      fenAfter: move.after,
      captured: move.captured,
      aiReason: reason,
    };

    const nextMoves = [...movesRef.current, record];
    movesRef.current = nextMoves;
    setMoves(nextMoves);
    setFen(move.after);
    setLastMove({ from: move.from, to: move.to });
    setSelected(null);
    setTargets([]);
    setPromotion(null);

    if (actor === 'you') {
      const sample: MoveSample = {
        color: move.color,
        fenBefore: move.before,
        san: move.san,
        to: move.to,
        piece: move.piece,
        captured: move.captured,
        flags: move.flags,
        ply,
      };
      let firstOfGame = false;
      mutateProfile((draft) => {
        const style = styleForColor(draft, move.color);
        if (!countedGameRef.current) {
          recordGameStarted(style);
          countedGameRef.current = true;
          firstOfGame = true;
        }
        recordSample(style, sample);
      });
      learnedRef.current.set(recordId, { color: move.color, sample, firstOfGame });
    }

    if (outcome) {
      setResult(outcome);
      setResultDismissed(false);
    }

    changePhase('review');
    void reviewMove(record, outcome);
    return true;
  }

  // The clone moves only after Stockfish has finished grading the player's move.
  useEffect(() => {
    if (phase !== 'ai') return;
    const id = gameIdRef.current;
    const timer = window.setTimeout(() => {
      if (phaseRef.current !== 'ai' || gameIdRef.current !== id) return;
      const game = gameRef.current;
      const outcome = readOutcome(game);
      if (outcome) {
        setResult(outcome);
        setResultDismissed(false);
        changePhase('over');
        return;
      }
      const style = styleForColor(profileRef.current, aiColorRef.current);
      const decision = chooseAIMove(game.fen(), style, fidelityRef.current);
      if (!decision) {
        changePhase('player');
        return;
      }
      const played = playMove(
        {
          from: decision.move.from,
          to: decision.move.to,
          promotion: decision.move.promotion as PromotionPiece | undefined,
        },
        'ai',
        decision.reason,
      );
      if (!played) {
        // Try again instead of leaving the game stuck on the clone's turn.
        gameIdRef.current += 1;
        setGameId(gameIdRef.current);
      }
    }, 620);

    return () => window.clearTimeout(timer);
    // playMove and changePhase use refs for live values, so phase + gameId are enough here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, gameId]);

  function clearSelection() {
    setSelected(null);
    setTargets([]);
  }

  function selectSquare(square: string) {
    if (phaseRef.current !== 'player') return;
    const game = gameRef.current;
    let piece;
    try {
      piece = game.get(square as Square);
    } catch {
      return;
    }
    if (!piece || piece.color !== playerColorRef.current || piece.color !== game.turn()) return;
    const legal = game.moves({ square: square as Square, verbose: true });
    setSelected(square);
    setTargets(Array.from(new Set(legal.map((move) => move.to))));
  }

  function attemptMove(from: string, to: string) {
    if (phaseRef.current !== 'player') return;
    const game = gameRef.current;
    let piece;
    try {
      piece = game.get(from as Square);
    } catch {
      return;
    }
    if (!piece || piece.color !== playerColorRef.current || piece.color !== game.turn()) return;
    const legal = game
      .moves({ square: from as Square, verbose: true })
      .filter((move) => move.to === to);
    if (legal.length === 0) {
      clearSelection();
      return;
    }
    if (legal.some((move) => move.promotion)) {
      setSelected(null);
      setTargets([]);
      setPromotion({ from, to });
      return;
    }
    playMove({ from, to }, 'you');
  }

  function handleSquareClick(square: string) {
    if (phaseRef.current !== 'player') return;
    const game = gameRef.current;
    let piece;
    try {
      piece = game.get(square as Square);
    } catch {
      return;
    }

    if (selected) {
      if (square === selected) {
        clearSelection();
        return;
      }
      if (targets.includes(square)) {
        attemptMove(selected, square);
        return;
      }
      if (piece && piece.color === playerColorRef.current) {
        selectSquare(square);
        return;
      }
      clearSelection();
      return;
    }

    if (piece && piece.color === playerColorRef.current) selectSquare(square);
  }

  function handlePromotion(piece: PromotionPiece) {
    if (!promotion) return;
    const pending = promotion;
    setPromotion(null);
    playMove({ from: pending.from, to: pending.to, promotion: piece }, 'you');
  }

  function startNewGame(color: Color, announce = true) {
    analysisJobRef.current += 1;
    gameIdRef.current += 1;

    const game = new Chess();
    gameRef.current = game;
    playerColorRef.current = color;
    aiColorRef.current = color === 'w' ? 'b' : 'w';
    countedGameRef.current = false;
    learnedRef.current.clear();
    movesRef.current = [];
    startedAtRef.current = Date.now();

    setPlayerColor(color);
    setGameId(gameIdRef.current);
    setGameKey(newGameKey());
    setFen(game.fen());
    setMoves([]);
    setSelected(null);
    setTargets([]);
    setLastMove(null);
    setPromotion(null);
    setResult(null);
    setResultDismissed(false);
    setLive(null);
    changePhase(color === 'w' ? 'player' : 'ai');

    if (announce) {
      showToast(
        color === 'w'
          ? 'New game. You play White.'
          : 'New game. You play Black. Doppelgänger opens.',
      );
    }
  }

  function chooseColor(color: Color) {
    if (color === playerColor) return;
    startNewGame(color);
  }

  function handleFidelityChange(value: number) {
    const next = Math.max(0, Math.min(100, Math.round(value)));
    fidelityRef.current = next;
    setFidelity(next);
    try {
      window.localStorage.setItem(FIDELITY_KEY, String(next));
    } catch {
      // Ignore blocked storage.
    }
  }

  function toggleShowEval() {
    setShowEval((current) => {
      const next = !current;
      try {
        window.localStorage.setItem(SHOW_EVAL_KEY, next ? '1' : '0');
      } catch {
        // Ignore blocked storage.
      }
      return next;
    });
  }

  function undoMove() {
    if (phaseRef.current !== 'player' && phaseRef.current !== 'over') return;
    if (result?.type === 'resign') return;
    const game = gameRef.current;
    const history = game.history({ verbose: true });
    if (history.length === 0) return;

    analysisJobRef.current += 1;
    gameIdRef.current += 1;

    let removed = 0;
    const last = history[history.length - 1];
    if (last.color === aiColorRef.current) {
      game.undo();
      removed += 1;
      const previous = game.history({ verbose: true });
      if (previous.length > 0 && previous[previous.length - 1].color === playerColorRef.current) {
        game.undo();
        removed += 1;
      }
    } else {
      game.undo();
      removed += 1;
    }

    const removedRecords = movesRef.current.slice(Math.max(0, movesRef.current.length - removed));
    let lostFirstMove = false;
    mutateProfile((draft) => {
      for (const old of removedRecords) {
        const learned = learnedRef.current.get(old.id);
        if (!learned) continue;
        learnedRef.current.delete(old.id);
        const style = styleForColor(draft, learned.color);
        forgetSample(style, learned.sample);
        if (learned.firstOfGame) {
          style.games = Math.max(0, style.games - 1);
          lostFirstMove = true;
        }
      }
    });
    if (lostFirstMove) countedGameRef.current = false;

    const nextMoves = movesRef.current.slice(0, Math.max(0, movesRef.current.length - removed));
    movesRef.current = nextMoves;
    setMoves(nextMoves);
    setFen(game.fen());
    const remaining = game.history({ verbose: true });
    const previousMove = remaining[remaining.length - 1];
    setLastMove(previousMove ? { from: previousMove.from, to: previousMove.to } : null);
    setSelected(null);
    setTargets([]);
    setPromotion(null);
    setResult(null);
    setResultDismissed(false);
    setLive(null);
    setGameId(gameIdRef.current);
    changePhase(
      game.isGameOver() ? 'over' : game.turn() === playerColorRef.current ? 'player' : 'ai',
    );
    showToast(removed > 1 ? 'Took back your last move and the AI reply.' : 'Took back the last move.');
  }

  function resignGame() {
    if (phaseRef.current === 'over' || moves.length === 0) return;
    analysisJobRef.current += 1;
    gameIdRef.current += 1;
    const player = playerColorRef.current;
    setSelected(null);
    setTargets([]);
    setPromotion(null);
    setResult({
      type: 'resign',
      winner: player === 'w' ? 'b' : 'w',
      detail: 'You resigned the game.',
    });
    setResultDismissed(false);
    setGameId(gameIdRef.current);
    changePhase('over');
  }

  async function handleCopyPgn() {
    const game = gameRef.current;
    if (game.history().length === 0) return;
    const pgn = game.pgn({ maxWidth: 80 });
    const ok = await copyText(pgn);
    showToast(ok ? 'PGN copied to clipboard.' : 'The browser blocked clipboard access.');
  }

  function handleImportPgn(text: string): ImportResult {
    let importResult: ImportResult = { games: 0, moves: 0, failed: 0, errors: [] };
    mutateProfile((draft) => {
      importResult = importPgn(draft, text);
    });
    if (importResult.moves > 0) {
      showToast(
        `Learned ${importResult.moves} ${importResult.moves === 1 ? 'move' : 'moves'} from ${importResult.games} ${importResult.games === 1 ? 'game' : 'games'}.`,
      );
    }
    return importResult;
  }

  function resetMemory() {
    clearSavedProfile();
    const empty = createEmptyProfile();
    profileRef.current = empty;
    setProfile(empty);
    countedGameRef.current = false;
    learnedRef.current.clear();
    setActiveModal(null);
    showToast('Style memory cleared.');
  }

  function deleteHistoryGame(id: string) {
    setHistoryGames((previous) => {
      const next = removeGame(previous, id);
      saveHistory(next);
      return next;
    });
  }

  function clearHistory() {
    clearHistoryStorage();
    setHistoryGames([]);
    showToast('History cleared.');
  }

  /** Save the Review tab ratings of every move (you and the clone) on the current game. */
  function applyReviewRatings(verdicts: (Verdict | 'unavailable')[]) {
    setMoves((previous) => {
      let changed = false;
      const next = previous.map((move, index) => {
        const verdict = verdicts[index];
        if (!verdict || verdict === 'unavailable' || move.verdict === verdict) return move;
        changed = true;
        return { ...move, verdict };
      });
      return changed ? next : previous;
    });
  }

  /** Save ratings that History worked out for a saved game. */
  function rateHistoryGame(id: string, verdicts: (Verdict | 'unavailable')[]) {
    setHistoryGames((previous) => {
      let changed = false;
      const next = previous.map((game) => {
        if (game.id !== id) return game;
        let gameChanged = false;
        const ratedMoves = game.moves.map((move, index) => {
          const verdict = verdicts[index];
          if (!verdict || verdict === 'unavailable' || move.verdict === verdict) return move;
          gameChanged = true;
          return { ...move, verdict };
        });
        if (!gameChanged) return game;
        changed = true;
        return { ...game, moves: ratedMoves };
      });
      if (!changed) return previous;
      saveHistory(next);
      return next;
    });
    if (id === gameKey) applyReviewRatings(verdicts);
  }

  // Save a snapshot of the current game after every change, so History stays up to date.
  useEffect(() => {
    if (moves.length === 0) {
      setHistoryGames((previous) => {
        if (!previous.some((game) => game.id === gameKey)) return previous;
        const next = removeGame(previous, gameKey);
        saveHistory(next);
        return next;
      });
      return;
    }
    const sans = moves.map((move) => move.san);
    const info = detectOpening(sans);
    const graded = moves.filter(
      (move) =>
        move.actor === 'you' &&
        move.verdict &&
        move.verdict !== 'unavailable' &&
        move.accuracy !== undefined,
    );
    const snapshot: SavedGame = {
      id: gameKey,
      startedAt: startedAtRef.current,
      updatedAt: Date.now(),
      playerColor,
      moves: moves.map((move) => ({
        san: move.san,
        color: move.color,
        actor: move.actor,
        verdict: move.verdict,
      })),
      plies: moves.length,
      result,
      opening: info ? { eco: info.eco, name: info.name } : null,
      accuracy: averageAccuracy(graded.map((move) => move.accuracy as number)),
      finished: result !== null,
    };
    setHistoryGames((previous) => {
      const next = upsertGame(previous, snapshot);
      saveHistory(next);
      return next;
    });
  }, [moves, result, playerColor, gameKey]);

  const opening = useMemo(() => detectOpening(moves.map((move) => move.san)), [moves]);

  function statusText(): string {
    if (phase === 'over') return result ? resultTitle(result, playerColor) : 'Game over';
    if (phase === 'ai') return 'Doppelgänger is choosing a move…';
    if (phase === 'review') {
      const latest = moves[moves.length - 1];
      return latest?.actor === 'you'
        ? 'Stockfish is checking your move…'
        : 'Stockfish is updating the evaluation…';
    }
    return gameRef.current.inCheck() ? 'Your move. You are in check.' : 'Your move';
  }

  const lastAiMove = [...moves].reverse().find((move) => move.actor === 'ai');
  const aiSubtext =
    lastAiMove?.aiReason ??
    (aiStyle.moves > 0
      ? `Ready to copy your ${COLOR_NAME[aiColor]} habits.`
      : `No ${COLOR_NAME[aiColor]} data yet. It learns while you play.`);

  const userCaptures = capturedBy(moves, 'you');
  const aiCaptures = capturedBy(moves, 'ai');
  const materialDiff = capturedPoints(userCaptures) - capturedPoints(aiCaptures);

  const evalShare = live ? winProbabilityWhite(live.score, live.turn) : 0.5;
  const boardEvalLabel = live
    ? formatWhiteEval(live.score, live.turn)
    : engineStatus === 'loading'
      ? 'Loading'
      : '—';
  const interactive = phase === 'player';

  const undoDisabled =
    phase === 'ai' || phase === 'review' || moves.length === 0 || result?.type === 'resign';
  const resignDisabled = phase === 'over' || moves.length === 0;

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">
              <img src={pieceSrc('b', 'n')} alt="" />
            </span>
            <div className="brand-copy">
              <div className="brand-name"><span>Clone</span><em>Gambit</em></div>
              <span className="brand-tag">Chess that plays like you.</span>
            </div>
          </div>
          <div className="topbar-right">
            <button type="button" className="top-link" onClick={() => setActiveModal('how')}>
              How it learns
            </button>
            <span className={`engine-pill ${engineStatus}`}>
              <span className="engine-dot" />
              {engineStatus === 'ready'
                ? 'Stockfish ready'
                : engineStatus === 'loading'
                  ? 'Stockfish loading'
                  : 'Stockfish offline'}
            </span>
          </div>
        </div>
      </header>

      <main className="app-main">
        <nav className="app-tabs" role="tablist" aria-label="Sections">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'play'}
            className={`app-tab ${tab === 'play' ? 'active' : ''}`}
            onClick={() => setTab('play')}
          >
            Play
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'review'}
            className={`app-tab ${tab === 'review' ? 'active' : ''}`}
            onClick={() => setTab('review')}
          >
            Review
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'history'}
            className={`app-tab ${tab === 'history' ? 'active' : ''}`}
            onClick={() => setTab('history')}
          >
            History
            {historyGames.length > 0 && <span className="tab-badge">{historyGames.length}</span>}
          </button>
        </nav>

        {tab === 'play' && (
        <div className="workspace">
          <SidePanel
            playerColor={playerColor}
            fidelity={fidelity}
            profile={profile}
            onChooseColor={chooseColor}
            onFidelityChange={handleFidelityChange}
            onImportClick={() => setActiveModal('pgn')}
            onHowClick={() => setActiveModal('how')}
            onResetClick={() => setActiveModal('reset')}
          />

          <section className="board-column" aria-label="Chess game">
            <div className="player-bar ai-bar">
              <span className="avatar ai-avatar" aria-hidden="true">{COLOR_NAME[aiColor][0]}</span>
              <div className="player-info">
                <div className="player-line">
                  <strong>Doppelgänger</strong>
                  <span className="style-tag">Your {COLOR_NAME[aiColor]} style</span>
                </div>
                <span className="player-sub" title={aiSubtext}>{aiSubtext}</span>
              </div>
              <CapturedTray
                types={aiCaptures}
                color={playerColor}
                edge={materialDiff < 0 ? -materialDiff : 0}
              />
            </div>

            <Board
              fen={fen}
              orientation={playerColor}
              playerColor={playerColor}
              interactive={interactive}
              selected={selected}
              targets={targets}
              lastMove={lastMove}
              evalWhiteShare={evalShare}
              evalLabel={boardEvalLabel}
              evalPending={engineStatus === 'loading' || phase === 'review'}
              showEval={showEval}
              onSquareClick={handleSquareClick}
              onDragStartSquare={selectSquare}
              onDropMove={attemptMove}
            />

            <div className="player-bar you-bar">
              <span className="avatar you-avatar" aria-hidden="true"><User size={18} /></span>
              <div className="player-info">
                <div className="player-line">
                  <strong>You</strong>
                  <span className="style-tag you-tag">{COLOR_NAME[playerColor]}</span>
                </div>
                <span className="player-sub">Your moves train your {COLOR_NAME[playerColor]} style.</span>
              </div>
              <CapturedTray
                types={userCaptures}
                color={aiColor}
                edge={materialDiff > 0 ? materialDiff : 0}
              />
            </div>

            <div className="board-controls">
              <div className={`turn-status ${phase}`} aria-live="polite">
                <span className="status-dot" />
                {statusText()}
              </div>
              <div className="control-buttons">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={toggleShowEval}
                  aria-pressed={!showEval}
                  title={showEval ? 'Hide the Stockfish rating for this match' : 'Show the Stockfish rating again'}
                >
                  {showEval ? <EyeOff size={15} /> : <Eye size={15} />}
                  {showEval ? 'Hide rating' : 'Show rating'}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={undoMove}
                  disabled={undoDisabled}
                >
                  <Undo2 size={15} />
                  Undo
                </button>
                <button
                  type="button"
                  className="btn btn-danger-ghost btn-sm"
                  onClick={resignGame}
                  disabled={resignDisabled}
                >
                  <Flag size={15} />
                  Resign
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => startNewGame(playerColor)}
                >
                  <RefreshCw size={15} />
                  New game
                </button>
              </div>
            </div>

            <div className="opening-bar" aria-live="polite">
              <div className="opening-main">
                <span className="card-kicker">Opening</span>
                {opening ? (
                  <div className="opening-line">
                    <strong>{opening.name}</strong>
                    <span className="opening-eco">{opening.eco}</span>
                  </div>
                ) : (
                  <div className="opening-line">
                    <strong>{moves.length === 0 ? 'Waiting for the first move' : 'Unnamed opening'}</strong>
                  </div>
                )}
              </div>
              {opening && opening.inBook && opening.next.length > 0 && (
                <div className="opening-next">
                  <span className="mini-label">Heading toward</span>
                  <div className="chip-row">
                    {opening.next.map((next) => (
                      <span className="move-chip opening-chip" key={next.san} title={next.name ?? undefined}>
                        <strong>{nextSanLabel(next.san, moves.length)}</strong>
                        {next.name && <em>{next.name}</em>}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {opening && !opening.inBook && moves.length > 0 && (
                <p className="opening-note">
                  Out of the book after {opening.bookPlies} {opening.bookPlies === 1 ? 'move' : 'plies'}.
                </p>
              )}
            </div>
          </section>

          <ReviewPanel
            moves={moves}
            live={live}
            engineStatus={engineStatus}
            engineError={engineError}
            result={result}
            showEval={showEval}
            onCopyPgn={() => { void handleCopyPgn(); }}
          />
        </div>
        )}

        {tab === 'review' && (
          <ReviewTab
            gameKey={gameKey}
            moves={moves}
            playerColor={playerColor}
            result={result}
            peekCache={(target) => cacheRef.current.get(target)}
            onRated={applyReviewRatings}
            onBackToGame={() => setTab('play')}
          />
        )}

        {tab === 'history' && (
          <HistoryTab
            games={historyGames}
            onDelete={deleteHistoryGame}
            onClear={clearHistory}
            onRated={rateHistoryGame}
            onBackToGame={() => setTab('play')}
          />
        )}

        <footer className="page-footer">
          <span>Stockfish 19 Lite · GPLv3</span>
          <span className="footer-dot">·</span>
          <span>Piece set by Colin M. L. Burnett</span>
          <span className="footer-dot">·</span>
          <span>Your style memory stays in this browser.</span>
        </footer>
      </main>

      {result && !resultDismissed && (
        <ResultModal
          result={result}
          playerColor={playerColor}
          onReview={() => {
            setResultDismissed(true);
            setTab('review');
          }}
          onNewGame={() => startNewGame(playerColor)}
        />
      )}

      {activeModal === 'pgn' && (
        <PgnModal onClose={() => setActiveModal(null)} onImport={handleImportPgn} />
      )}
      {activeModal === 'how' && (
        <HowModal onClose={() => setActiveModal(null)} onOpenImport={() => setActiveModal('pgn')} />
      )}
      {activeModal === 'reset' && (
        <ConfirmModal
          title="Reset style memory?"
          body="This clears every learned White and Black move, all style habits, and both game counts from this browser. Your current game stays on the board. This cannot be undone."
          confirmLabel="Reset memory"
          onConfirm={resetMemory}
          onCancel={() => setActiveModal(null)}
        />
      )}
      {promotion && (
        <PromotionModal
          color={playerColor}
          onPick={handlePromotion}
          onCancel={() => {
            setPromotion(null);
            clearSelection();
          }}
        />
      )}

      {toast && (
        <div className="toast" role="status">
          <Check size={15} />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
