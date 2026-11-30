import React from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import {
  CHARACTERS,
  CharacterConfig,
  CharacterId,
  DIFFICULTIES,
  DifficultyConfig,
  DifficultyId,
  GamePhase,
  HudSnapshot,
} from '../game/types';

interface GameOverlaysProps {
  phase: GamePhase;
  hud: HudSnapshot;
  muted: boolean;
  isTouchDevice: boolean;
  selectedCharacter: CharacterId;
  selectedDifficulty: DifficultyId;
  onSelectCharacter: (id: CharacterId) => void;
  onSelectDifficulty: (id: DifficultyId) => void;
  onStart: () => void;
  onResume: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
  onToggleMute: () => void;
}

const CHARACTER_LIST: CharacterConfig[] = [
  CHARACTERS.strider,
  CHARACTERS.solaris,
  CHARACTERS.vespera,
];

const DIFFICULTY_LIST: DifficultyConfig[] = [
  DIFFICULTIES.easy,
  DIFFICULTIES.medium,
  DIFFICULTIES.hard,
];

const RunnerEmblem: React.FC<{ char: CharacterConfig }> = ({ char }) => (
  <svg
    viewBox="0 0 40 40"
    className="h-8 w-8 sm:h-9 sm:w-9 shrink-0"
    aria-hidden="true"
  >
    <path
      d={
        char.id === 'solaris'
          ? 'M18 14 C11 15, 6 20, 3 26 L12 24 C15 21, 18 19, 21 18 Z'
          : 'M18 15 C12 15, 7 18, 3 22 L6 24 C10 21, 14 19, 19 19 Z'
      }
      fill={char.scarfColor}
    />
    <circle
      cx="24"
      cy="10"
      r="4.5"
      fill={char.id === 'vespera' ? '#EDE9FE' : char.id === 'solaris' ? '#FEF3C7' : '#F8FAFC'}
    />
    <rect x="20" y="7.5" width="8.5" height="2" fill={char.scarfColor} rx="0.5" />
    <rect x="19" y="15.5" width="8.5" height="12" rx="3" fill={char.suitColor} />
    {char.id === 'solaris' && (
      <rect x="21" y="17.5" width="5" height="3" fill="#FDE047" />
    )}
    <path
      d="M21 27 L15 35 M25 27 L31 34"
      stroke="#CBD5E1"
      strokeWidth="3"
      strokeLinecap="round"
    />
  </svg>
);

export const GameOverlays: React.FC<GameOverlaysProps> = ({
  phase,
  hud,
  muted,
  isTouchDevice,
  selectedCharacter,
  selectedDifficulty,
  onSelectCharacter,
  onSelectDifficulty,
  onStart,
  onResume,
  onRestart,
  onReturnTitle,
  onToggleMute,
}) => {
  if (phase === 'PLAYING') return null;

  if (phase === 'TITLE_MENU') {
    return (
      <div className="absolute inset-0 flex flex-col justify-between p-4 sm:p-8 lg:p-10 pointer-events-none overflow-y-auto">
        {/* Top utility row: Mute button only */}
        <div className="flex justify-end shrink-0">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-md bg-slate-950/70 text-slate-100 border border-white/15 hover:bg-slate-900/90 focus-visible:outline-2 focus-visible:outline-amber-400 transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>

        {/* Calm Sky Lockup + Runner Selector */}
        <div className="max-w-3xl my-auto py-2">
          <svg
            viewBox="0 0 460 112"
            className="w-full max-w-[260px] sm:max-w-[380px] lg:max-w-[420px] h-auto drop-shadow-[0_4px_18px_rgba(15,23,42,0.55)]"
            role="img"
            aria-label="Suncrest Run: Starlight Overdrive"
          >
            <circle cx="36" cy="48" r="24" fill="#F59E0B" />
            <path d="M12 56 L60 56 L48 72 L12 72 Z" fill="#EF4444" />
            <path d="M26 30 L52 30 L42 44 L18 44 Z" fill="#FEF3C7" opacity="0.9" />
            <text
              x="78"
              y="56"
              fill="#FFFFFF"
              fontFamily="Barlow Condensed, sans-serif"
              fontWeight="800"
              fontSize="54"
              letterSpacing="2"
            >
              SUNCREST
            </text>
            <text
              x="80"
              y="96"
              fill="#FDE68A"
              fontFamily="Barlow Condensed, sans-serif"
              fontWeight="700"
              fontSize="36"
              letterSpacing="10"
            >
              RUN
            </text>
          </svg>

          <p className="mt-1.5 sm:mt-2 text-xs sm:text-base text-slate-100/90 max-w-lg drop-shadow-[0_2px_6px_rgba(15,23,42,0.85)]">
            Starlight Overdrive · Sprint elevated rooftops, vault steam vents, and smash security drones from Dusk into Starlight.
          </p>

          {hud.bestDistance > 0 && (
            <p className="mt-1 text-xs sm:text-sm font-medium text-amber-200 drop-shadow-[0_1px_4px_rgba(15,23,42,0.9)] font-mono-tabular">
              Personal Best ({DIFFICULTIES[selectedDifficulty].name}) · {hud.bestDistance.toLocaleString()}m
            </p>
          )}

          {/* Selectable Character Cards */}
          <div
            className="mt-3 sm:mt-4 grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-2.5 pointer-events-auto"
            role="radiogroup"
            aria-label="Select runner"
          >
            {CHARACTER_LIST.map((char) => {
              const active = selectedCharacter === char.id;
              const unlockedByBest = hud.bestDistance >= char.unlockMeters;
              const tierLabel =
                char.unlockMeters === 0
                  ? 'Default'
                  : unlockedByBest
                  ? `Unlocked · ${char.unlockMeters}m`
                  : `${char.unlockMeters}m Tier · Ready`;

              return (
                <button
                  key={char.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onSelectCharacter(char.id)}
                  className={`flex items-center sm:items-start gap-2.5 sm:gap-3 rounded-lg p-2.5 sm:p-3 text-left transition-all cursor-pointer border focus-visible:outline-2 focus-visible:outline-amber-400 ${
                    active
                      ? 'bg-slate-900/90 border-amber-400 shadow-lg'
                      : 'bg-slate-950/75 border-white/15 hover:bg-slate-900/80 hover:border-white/30'
                  }`}
                >
                  <RunnerEmblem char={char} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-display text-lg sm:text-xl font-bold tracking-wide text-white whitespace-nowrap">
                        {char.name}
                      </span>
                      <span
                        className={`text-[10px] sm:text-[11px] font-medium whitespace-nowrap ${
                          active ? 'text-amber-300' : 'text-slate-400'
                        }`}
                      >
                        {tierLabel}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] sm:text-xs text-slate-300 leading-snug">
                      {char.abilitySummary}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* 3-Button Difficulty Selector */}
          <div
            className="mt-2.5 sm:mt-3 grid grid-cols-3 gap-2 pointer-events-auto"
            role="radiogroup"
            aria-label="Select difficulty"
          >
            {DIFFICULTY_LIST.map((diff) => {
              const active = selectedDifficulty === diff.id;
              const modeBest = hud.bestByDifficulty[diff.id] || 0;
              return (
                <button
                  key={diff.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onSelectDifficulty(diff.id)}
                  className={`flex flex-col rounded-md px-2.5 py-2 sm:px-3 sm:py-2 text-left transition-all cursor-pointer border focus-visible:outline-2 focus-visible:outline-amber-400 ${
                    active
                      ? 'bg-slate-900/90 border-amber-400 shadow-md'
                      : 'bg-slate-950/70 border-white/15 hover:bg-slate-900/80 hover:border-white/30'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-1.5">
                    <span
                      className={`font-display text-base sm:text-lg font-bold tracking-wide ${
                        active ? 'text-amber-300' : 'text-white'
                      }`}
                    >
                      {diff.name}
                    </span>
                    {modeBest > 0 && (
                      <span className="text-[10px] sm:text-[11px] font-mono-tabular text-slate-300">
                        {modeBest}m
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] sm:text-xs text-slate-300 leading-tight">
                    {diff.subtitle}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mt-3.5 sm:mt-4 flex flex-wrap items-center gap-3 sm:gap-4 pointer-events-auto">
            <button
              type="button"
              onClick={onStart}
              className="px-6 sm:px-7 py-2.5 sm:py-3 rounded-md bg-amber-400 hover:bg-amber-300 active:scale-[0.98] text-slate-950 font-bold text-sm sm:text-base tracking-wide shadow-lg transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-white whitespace-nowrap shrink-0"
            >
              Start Run
            </button>
            <span className="text-xs sm:text-sm font-medium text-slate-200/85 drop-shadow-[0_1px_4px_rgba(15,23,42,0.9)]">
              Running as {CHARACTERS[selectedCharacter].name} · {DIFFICULTIES[selectedDifficulty].name}
            </span>
          </div>
        </div>

        {/* Single flat control-hint line adapted for touch vs desktop */}
        <div className="pt-2 text-[11px] sm:text-sm font-medium text-slate-100/85 drop-shadow-[0_1px_4px_rgba(15,23,42,0.95)] shrink-0">
          {isTouchDevice
            ? 'Tap Left: Jump · Swipe Down / Button: Slide · Swipe Right / Button: Dash'
            : 'Space / W Jump (Hold to Glide as Vespera) · S / Down Slide · Shift Dash · Esc Pause'}
        </div>
      </div>
    );
  }

  if (phase === 'PAUSED') {
    return (
      <div className="absolute inset-0 flex items-center justify-center bg-slate-950/60 p-4">
        <div className="w-full max-w-sm rounded-lg bg-slate-900 border border-slate-700 p-5 sm:p-6 shadow-2xl">
          <h2 className="font-display text-3xl font-bold tracking-tight text-white">
            Run Paused
          </h2>
          <p className="mt-1 text-sm text-slate-300 font-mono-tabular">
            {CHARACTERS[selectedCharacter].name} · {DIFFICULTIES[selectedDifficulty].name} · {hud.distance.toLocaleString()}m · Score {hud.score.toLocaleString()}
          </p>

          <div className="mt-5 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onResume}
              className="w-full py-2.5 px-4 rounded-md bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm transition-colors cursor-pointer"
            >
              Resume
            </button>
            <button
              type="button"
              onClick={onRestart}
              className="w-full py-2.5 px-4 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-sm border border-slate-700 transition-colors cursor-pointer"
            >
              Restart Run
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              className="w-full py-2.5 px-4 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium text-sm border border-slate-700 transition-colors cursor-pointer"
            >
              {muted ? 'Audio: Off' : 'Audio: On'}
            </button>
            <button
              type="button"
              onClick={onReturnTitle}
              className="w-full py-2 px-4 text-slate-400 hover:text-slate-200 text-sm font-medium transition-colors cursor-pointer"
            >
              Title Screen
            </button>
          </div>
        </div>
      </div>
    );
  }

  // GAME_OVER
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-slate-950/65 p-4">
      <div className="w-full max-w-md rounded-lg bg-slate-900 border border-slate-700 p-5 sm:p-7 shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
            Run Complete
          </h2>
          <div className="flex items-center gap-2">
            {hud.scoreMultiplier > 1 && (
              <span className="rounded-sm border border-amber-300/60 bg-amber-400/20 px-2 py-0.5 text-xs font-bold tracking-wide text-amber-300">
                {hud.scoreMultiplier}x Multiplier
              </span>
            )}
            {hud.isNewBest && (
              <span className="text-xs font-bold tracking-wide text-amber-300">
                New Best Distance
              </span>
            )}
          </div>
        </div>

        <p className="mt-1 text-sm text-slate-300">
          {CHARACTERS[selectedCharacter].name} · {DIFFICULTIES[hud.difficulty].name} · {hud.deathReason}
        </p>

        <div className="mt-4 sm:mt-5 grid grid-cols-3 gap-3 sm:gap-4 border-y border-slate-800 py-3.5 sm:py-4">
          <div>
            <div className="text-xs text-slate-400">Distance</div>
            <div className="mt-0.5 font-display text-2xl font-bold text-white tabular-nums">
              {hud.distance.toLocaleString()}m
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">
              Score{hud.scoreMultiplier > 1 ? ` (${hud.scoreMultiplier}x)` : ''}
            </div>
            <div className="mt-0.5 font-display text-2xl font-bold text-amber-300 tabular-nums">
              {hud.score.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">
              Best ({DIFFICULTIES[hud.difficulty].name})
            </div>
            <div className="mt-0.5 font-display text-2xl font-bold text-slate-200 tabular-nums">
              {hud.bestDistance.toLocaleString()}m
            </div>
          </div>
        </div>

        <div className="mt-5 sm:mt-6 flex items-center gap-3">
          <button
            type="button"
            onClick={onRestart}
            className="flex-1 py-3 px-5 rounded-md bg-amber-400 hover:bg-amber-300 active:scale-[0.98] text-slate-950 font-bold text-sm transition-all cursor-pointer whitespace-nowrap"
          >
            Play Again
          </button>
          <button
            type="button"
            onClick={onReturnTitle}
            className="py-3 px-4 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium text-sm border border-slate-700 transition-colors cursor-pointer whitespace-nowrap"
          >
            Title
          </button>
        </div>
      </div>
    </div>
  );
};
