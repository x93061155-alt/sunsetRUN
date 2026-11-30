import React from 'react';
import { Pause, Volume2, VolumeX } from 'lucide-react';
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
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-4 sm:p-6">
      {/* Top perimeter HUD */}
      <div className="flex items-start justify-between gap-4">
        {/* Left: Distance, Score, Flow Combo, Active Abilities */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-baseline gap-3">
            <span className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-white drop-shadow-[0_2px_6px_rgba(15,23,42,0.75)] font-mono-tabular">
              {hud.distance.toLocaleString()}m
            </span>
            {hud.combo > 1 && (
              <span className="font-display text-2xl sm:text-3xl font-bold text-amber-300 drop-shadow-[0_2px_4px_rgba(15,23,42,0.8)] font-mono-tabular">
                x{hud.combo}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5 text-xs sm:text-sm font-medium text-slate-100/90 drop-shadow-[0_1px_3px_rgba(15,23,42,0.9)]">
            <span className="font-mono-tabular">Score {hud.score.toLocaleString()}</span>
            <span aria-hidden="true" className="text-slate-300/60">·</span>
            <span className="font-mono-tabular text-amber-200">
              Shards {hud.shards}
              {hud.shardStreak > 0 ? ` (${hud.shardStreak} streak)` : ''}
            </span>
            <span aria-hidden="true" className="text-slate-300/60">·</span>
            <span className="text-slate-200/85">{hud.biomeLabel}</span>
          </div>

          {/* Slim bar readouts for Dash / Shield / Magnet */}
          <div className="mt-1 flex items-center gap-4 text-xs font-medium text-slate-100 drop-shadow-[0_1px_3px_rgba(15,23,42,0.9)]">
            <div className="flex items-center gap-2">
              <span className="text-slate-200/85">Dash</span>
              <div className="h-1.5 w-16 overflow-hidden rounded-sm bg-slate-900/60">
                <div
                  className={`h-full transition-transform duration-75 origin-left ${
                    hud.dashRatio >= 1 ? 'bg-sky-400' : 'bg-slate-400'
                  }`}
                  style={{ transform: `scaleX(${hud.dashRatio})` }}
                />
              </div>
            </div>

            {hud.hasShield && (
              <span className="text-sky-300 font-semibold">Shield Active</span>
            )}

            {hud.magnetRatio > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-pink-300 font-semibold">Magnet</span>
                <div className="h-1.5 w-12 overflow-hidden rounded-sm bg-slate-900/60">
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
        <div className="flex items-center gap-3">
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
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            title={muted ? 'Unmute (M)' : 'Mute (M)'}
            className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-md bg-slate-950/65 text-slate-100 border border-white/15 hover:bg-slate-900/85 focus-visible:outline-2 focus-visible:outline-amber-400 transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={onPause}
            aria-label="Pause game"
            title="Pause (Esc)"
            className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-md bg-slate-950/65 text-slate-100 border border-white/15 hover:bg-slate-900/85 focus-visible:outline-2 focus-visible:outline-amber-400 transition-colors cursor-pointer"
          >
            <Pause className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Touch Controls (shown only on touch devices) */}
      {isTouchDevice && (
        <div className="pointer-events-auto flex items-end justify-between gap-3 pb-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                onSlidePress();
              }}
              onPointerUp={(e) => {
                e.preventDefault();
                onSlideRelease();
              }}
              onPointerCancel={onSlideRelease}
              onPointerLeave={onSlideRelease}
              className="h-14 px-6 rounded-md bg-slate-950/75 border border-white/20 text-sm font-semibold text-white active:scale-95 transition-transform"
            >
              Slide
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                onDashPress();
              }}
              className="h-14 px-6 rounded-md bg-sky-600/85 border border-sky-300/30 text-sm font-semibold text-white active:scale-95 transition-transform"
            >
              Dash
            </button>
          </div>
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onJumpPress();
            }}
            onPointerUp={(e) => {
              e.preventDefault();
              onJumpRelease();
            }}
            onPointerCancel={onJumpRelease}
            className="h-16 px-8 rounded-md bg-amber-500 text-slate-950 text-base font-bold active:scale-95 transition-transform"
          >
            Jump
          </button>
        </div>
      )}
    </div>
  );
};
