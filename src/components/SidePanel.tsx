import { useEffect, useState, type CSSProperties } from 'react';
import { Info, Sparkles, Trash2, Upload } from 'lucide-react';
import {
  getStyleStats,
  type Color,
  type Profile,
} from '../lib/style';
import { COLOR_NAME, pieceSrc } from '../lib/game';

interface SidePanelProps {
  playerColor: Color;
  fidelity: number;
  profile: Profile;
  onChooseColor: (color: Color) => void;
  onFidelityChange: (value: number) => void;
  onImportClick: () => void;
  onHowClick: () => void;
  onResetClick: () => void;
}

function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

export function SidePanel({
  playerColor,
  fidelity,
  profile,
  onChooseColor,
  onFidelityChange,
  onImportClick,
  onHowClick,
  onResetClick,
}: SidePanelProps) {
  const aiColor: Color = playerColor === 'w' ? 'b' : 'w';
  const [tab, setTab] = useState<Color>(aiColor);

  useEffect(() => {
    setTab(playerColor === 'w' ? 'b' : 'w');
  }, [playerColor]);

  const tabStyle = tab === 'w' ? profile.white : profile.black;
  const stats = getStyleStats(tabStyle);
  const sliderStyle = { '--pct': `${fidelity}%` } as CSSProperties;

  return (
    <aside className="side-panel" aria-label="Match setup and style memory">
      <section className="card setup-card">
        <span className="card-kicker">Match setup</span>
        <h2 className="card-title">Pick your side</h2>

        <div className="side-toggle" role="group" aria-label="Choose your color">
          {(['w', 'b'] as Color[]).map((color) => (
            <button
              key={color}
              type="button"
              className={`side-option ${playerColor === color ? 'active' : ''}`}
              onClick={() => onChooseColor(color)}
              aria-pressed={playerColor === color}
            >
              <img src={pieceSrc(color, 'k')} alt="" />
              {COLOR_NAME[color]}
            </button>
          ))}
        </div>

        <p className="side-copy">
          You play <strong>{COLOR_NAME[playerColor]}</strong>. Doppelgänger plays{' '}
          <strong>{COLOR_NAME[aiColor]}</strong> and copies your{' '}
          <strong>{COLOR_NAME[aiColor]}</strong> style.
        </p>
        <p className="micro-copy">Switching sides starts a new game.</p>
      </section>

      <section className="card fidelity-card">
        <div className="row-between">
          <div>
            <span className="card-kicker">Clone fidelity</span>
            <h2 className="card-title">How much should it play like you?</h2>
          </div>
          <span className="fidelity-value" aria-hidden="true">{fidelity}%</span>
        </div>
        <label className="sr-only" htmlFor="fidelity">
          Clone fidelity
        </label>
        <input
          id="fidelity"
          className="range"
          type="range"
          min={0}
          max={100}
          step={1}
          value={fidelity}
          style={sliderStyle}
          onChange={(event) => onFidelityChange(Number(event.target.value))}
        />
        <div className="range-labels">
          <span>Sound chess</span>
          <span>More like you</span>
        </div>
        <p className="micro-copy">
          Higher means the AI repeats your moves and habits more closely, even when Stockfish disagrees.
        </p>
      </section>

      <section className="card memory-card">
        <div className="row-between">
          <div>
            <span className="card-kicker">Style memory</span>
            <h2 className="card-title">What your clone knows</h2>
          </div>
          <span className="local-pill">On this device</span>
        </div>

        <div className="memory-tabs" role="tablist" aria-label="Style memory by color">
          {(['w', 'b'] as Color[]).map((color) => {
            const colorStats = getStyleStats(color === 'w' ? profile.white : profile.black);
            return (
              <button
                key={color}
                type="button"
                role="tab"
                aria-selected={tab === color}
                className={`memory-tab ${tab === color ? 'active' : ''}`}
                onClick={() => setTab(color)}
              >
                <span className={`tab-dot ${color === 'w' ? 'dot-white' : 'dot-black'}`} />
                {COLOR_NAME[color]}
                <span className="tab-count">{colorStats.moves}</span>
              </button>
            );
          })}
        </div>

        {stats.moves === 0 ? (
          <div className="memory-empty">
            <span className="empty-icon"><Sparkles size={17} /></span>
            <p>
              No {COLOR_NAME[tab]} moves learned yet. Play as {COLOR_NAME[tab]}, or import a PGN to teach
              this side faster.
            </p>
          </div>
        ) : (
          <div className="memory-body">
            <div className="stat-grid">
              <div className="stat">
                <strong>{stats.games}</strong>
                <span>Games</span>
              </div>
              <div className="stat">
                <strong>{stats.moves}</strong>
                <span>Moves</span>
              </div>
              <div className="stat">
                <strong>{stats.positions}</strong>
                <span>Positions</span>
              </div>
            </div>

            <div className="metric-list">
              <div className="metric-row">
                <span>Captures per move</span>
                <strong>{percent(stats.captureRate)}</strong>
                <div className="bar-track"><span style={{ width: percent(stats.captureRate) }} /></div>
              </div>
              <div className="metric-row">
                <span>Checks per move</span>
                <strong>{percent(stats.checkRate)}</strong>
                <div className="bar-track"><span style={{ width: percent(stats.checkRate) }} /></div>
              </div>
              <div className="metric-row">
                <span>Castles per game</span>
                <strong>{percent(stats.castleRate)}</strong>
                <div className="bar-track"><span style={{ width: percent(stats.castleRate) }} /></div>
              </div>
            </div>

            {stats.topFirstMoves.length > 0 && (
              <div className="opening-habits">
                <span className="mini-label">Usual first moves</span>
                <div className="chip-row">
                  {stats.topFirstMoves.map((item) => (
                    <span className="move-chip" key={item.san}>
                      {item.san}
                      <em>{item.count}×</em>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      <div className="side-actions">
        <button type="button" className="btn btn-outline btn-full" onClick={onImportClick}>
          <Upload size={16} />
          Teach with a PGN
        </button>
        <div className="side-links">
          <button type="button" className="text-link" onClick={onHowClick}>
            <Info size={14} />
            How it learns
          </button>
          <button type="button" className="text-link danger" onClick={onResetClick}>
            <Trash2 size={14} />
            Reset memory
          </button>
        </div>
      </div>
    </aside>
  );
}
