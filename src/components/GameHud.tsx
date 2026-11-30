import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Pause, Volume2, VolumeX, Zap } from 'lucide-react';
import { HudSnapshot } from '../game/types';

interface GameHudProps {
  hud: HudSnapshot;
  muted: boolean;
  isTouchDevice: boolean;
  onPause: () => void;
  onToggleMute: () => void;
  onJumpPress: () => void;
  onJumpRelease: () => void;
  onSlidePress: () => void;
  onSlideRelease: () => void;
  onDashPress: () => void;
}

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  muted,
  isTouchDevice,
  onPause,
  onToggleMute,
  onJumpPress,
  onJumpRelease,
  onSlidePress,
  onSlideRelease,
  onDashPress,
}) => {
  const [jumpPressed, setJumpPressed] = useState(false);
  const [slidePressed, setSlidePressed] = useState(false);
  const [dashPressed, setDashPressed] = useState(false);

  const dashReady = hud.dashRatio >= 1;
  const ringRadius = 26;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const dashOffset = ringCircumference * (1 - Math.max(0, Math.min(1, hud.dashRatio)));

  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3.5 sm:p-6">
      {/* Top perimeter HUD */}
      <div className="flex items-start justify-between gap-3">
        {/* Left: Distance, Score, Flow Combo, Active Abilities */}
        <div className="flex flex-col gap-1 min-w-0">
          <div className="flex items-baseline gap-2.5 sm:gap-3">
            <span className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-white drop-shadow-[0_2px_6px_rgba(15,23,42,0.75)] tabular-nums">
              {hud.distance.toLocaleString()}m
            </span>
            {hud.combo > 1 && (
              <span className="font-display text-2xl sm:text-3xl font-bold text-amber-300 drop-shadow-[0_2px_4px_rgba(15,23,42,0.8)] tabular-nums">
                x{hud.combo}
              </span>
            )}
            {hud.scoreMultiplier > 1 && (
              <span className="self-center rounded-sm border border-amber-300/60 bg-amber-400/20 px-1.5 py-0.5 text-[10px] sm:text-xs font-bold tracking-wide text-amber-200 drop-shadow-[0_1px_3px_rgba(15,23,42,0.9)]">
                {hud.scoreMultiplier}x Hard
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] sm:text-sm font-medium text-slate-100/90 drop-shadow-[0_1px_3px_rgba(15,23,42,0.9)]">
            <span className="font-mono-tabular">Score {hud.score.toLocaleString()}</span>
            <span aria-hidden="true" className="text-slate-300/60">·</span>
            <span className="font-mono-tabular text-amber-200">
              Shards {hud.shards}
              {hud.shardStreak > 0 ? ` (${hud.shardStreak})` : ''}
            </span>
            <span aria-hidden="true" className="hidden xs:inline text-slate-300/60">·</span>
            <span className="hidden xs:inline text-slate-200/85">
              {hud.biomeLabel}
            </span>
          </div>

          {/* Slim bar readouts for Dash / Shield / Magnet */}
          <div className="mt-0.5 flex items-center gap-3 sm:gap-4 text-[11px] sm:text-xs font-medium text-slate-100 drop-shadow-[0_1px_3px_rgba(15,23,42,0.9)]">
            <div className="flex items-center gap-1.5">
              <span className="text-slate-200/85">Dash</span>
              <div className="h-1.5 w-12 sm:w-16 overflow-hidden rounded-sm bg-slate-900/60">
                <div
                  className={`h-full transition-transform duration-75 origin-left ${
                    dashReady ? 'bg-sky-400' : 'bg-slate-400'
                  }`}
                  style={{ transform: `scaleX(${hud.dashRatio})` }}
                />
              </div>
            </div>

            {hud.hasShield && (
              <span className="text-sky-300 font-semibold">Shield Active</span>
            )}

            {hud.magnetRatio > 0 && (
              <div className="flex items-center gap-1.5">
                <span className="text-pink-300 font-semibold">Magnet</span>
                <div className="h-1.5 w-10 sm:w-12 overflow-hidden rounded-sm bg-slate-900/60">
                  <div
                    className="h-full bg-pink-400 origin-left"
                    style={{ transform: `scaleX(${hud.magnetRatio})` }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Best Run & Utility Actions */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {hud.bestDistance > 0 && (
            <div className="hidden sm:flex items-baseline gap-1.5 text-sm font-medium text-slate-100/90 drop-shadow-[0_1px_3px_rgba(15,23,42,0.9)] mr-1">
              <span className="text-slate-300/85">Best</span>
              <span className="font-mono-tabular font-semibold text-white">
                {hud.bestDistance.toLocaleString()}m
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            title={muted ? 'Unmute (M)' : 'Mute (M)'}
            className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-md bg-slate-950/65 text-slate-100 border border-white/15 hover:bg-slate-900/85 focus-visible:outline-2 focus-visible:outline-amber-400 transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            aria-label="Pause game"
            title="Pause (Esc)"
            className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-md bg-slate-950/65 text-slate-100 border border-white/15 hover:bg-slate-900/85 focus-visible:outline-2 focus-visible:outline-amber-400 transition-colors cursor-pointer"
          >
            <Pause className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Ergonomic Translucent Touch Controls (shown on coarse-pointer or <1024px viewports) */}
      {isTouchDevice && (
        <div className="flex items-end justify-between pb-1 sm:pb-2">
          {/* Bottom-Left: Jump Circle */}
          <button
            type="button"
            aria-label="Jump"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setJumpPressed(true);
              onJumpPress();
            }}
            onPointerUp={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setJumpPressed(false);
              onJumpRelease();
            }}
            onPointerCancel={() => {
              setJumpPressed(false);
              onJumpRelease();
            }}
            onPointerLeave={() => {
              if (jumpPressed) {
                setJumpPressed(false);
                onJumpRelease();
              }
            }}
            className={`pointer-events-auto flex h-16 w-16 flex-col items-center justify-center rounded-full border border-white/40 bg-slate-950/70 text-white shadow-lg transition-all select-none ${
              jumpPressed ? 'opacity-95 scale-95 border-amber-300' : 'opacity-45'
            }`}
          >
            <ArrowUp className="h-5 w-5" />
            <span className="text-[10px] font-bold tracking-wide">Jump</span>
          </button>

          {/* Bottom-Right: Dash (above) & Slide (below) */}
          <div className="flex flex-col items-center gap-3">
            {/* Dash Button with Radial Cooldown Ring */}
            <button
              type="button"
              aria-label="Dash"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setDashPressed(true);
                onDashPress();
              }}
              onPointerUp={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setDashPressed(false);
              }}
              onPointerCancel={() => setDashPressed(false)}
              onPointerLeave={() => setDashPressed(false)}
              className={`pointer-events-auto relative flex h-14 w-14 flex-col items-center justify-center rounded-full bg-slate-950/75 text-white shadow-lg transition-all select-none ${
                dashPressed
                  ? 'opacity-95 scale-95'
                  : dashReady
                  ? 'opacity-55'
                  : 'opacity-40'
              }`}
            >
              <svg
                viewBox="0 0 60 60"
                className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
                aria-hidden="true"
              >
                <circle
                  cx="30"
                  cy="30"
                  r={ringRadius}
                  fill="none"
                  stroke="rgba(255,255,255,0.22)"
                  strokeWidth="3.5"
                />
                <circle
                  cx="30"
                  cy="30"
                  r={ringRadius}
                  fill="none"
                  stroke={dashReady ? '#38BDF8' : '#F59E0B'}
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={dashOffset}
                />
              </svg>
              <Zap className={`h-4 w-4 ${dashReady ? 'text-sky-300' : 'text-slate-300'}`} />
              <span className="text-[9px] font-bold tracking-wide">Dash</span>
            </button>

            {/* Slide Button */}
            <button
              type="button"
              aria-label="Slide"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setSlidePressed(true);
                onSlidePress();
              }}
              onPointerUp={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setSlidePressed(false);
                onSlideRelease();
              }}
              onPointerCancel={() => {
                setSlidePressed(false);
                onSlideRelease();
              }}
              onPointerLeave={() => {
                if (slidePressed) {
                  setSlidePressed(false);
                  onSlideRelease();
                }
              }}
              className={`pointer-events-auto flex h-16 w-16 flex-col items-center justify-center rounded-full border border-white/40 bg-slate-950/70 text-white shadow-lg transition-all select-none ${
                slidePressed ? 'opacity-95 scale-95 border-amber-300' : 'opacity-45'
              }`}
            >
              <ArrowDown className="h-5 w-5" />
              <span className="text-[10px] font-bold tracking-wide">Slide</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
