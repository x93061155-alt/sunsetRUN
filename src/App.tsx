/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCw, X } from 'lucide-react';
import { GameHud } from './components/GameHud';
import { GameOverlays } from './components/GameOverlays';
import { SoundEngine } from './game/audio';
import { RunnerEngine } from './game/engine';
import { CharacterId, DifficultyId, GamePhase, HudSnapshot } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  distance: 0,
  bestDistance: 0,
  bestByDifficulty: { easy: 0, medium: 0, hard: 0 },
  score: 0,
  shards: 0,
  shardStreak: 0,
  combo: 1,
  hasShield: false,
  magnetRatio: 0,
  dashRatio: 1,
  biomeLabel: 'Dusk Phase',
  characterId: 'strider',
  difficulty: 'medium',
  scoreMultiplier: 1,
  isNewBest: false,
  deathReason: '',
};

const CHARACTER_ORDER: CharacterId[] = ['strider', 'solaris', 'vespera'];

interface ActiveTouch {
  startX: number;
  startY: number;
  side: 'left' | 'right';
  triggeredGesture: boolean;
  slidingActive: boolean;
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<RunnerEngine | null>(null);
  const soundRef = useRef<SoundEngine | null>(null);
  const activeTouchesRef = useRef<Map<number, ActiveTouch>>(new Map());

  const [phase, setPhase] = useState<GamePhase>('TITLE_MENU');
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [selectedCharacter, setSelectedCharacter] = useState<CharacterId>('strider');
  const [selectedDifficulty, setSelectedDifficulty] = useState<DifficultyId>('medium');
  const [muted, setMuted] = useState<boolean>(() => {
    try {
      return localStorage.getItem('suncrest_run_muted') === 'true';
    } catch {
      return false;
    }
  });
  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(false);
  const [isNarrowPortrait, setIsNarrowPortrait] = useState<boolean>(false);
  const [portraitDismissed, setPortraitDismissed] = useState<boolean>(false);

  useEffect(() => {
    const updateDeviceState = () => {
      const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
      const smallViewport = window.innerWidth < 1024;
      setIsTouchDevice(coarse || smallViewport || 'ontouchstart' in window);
      setIsNarrowPortrait(window.innerWidth < 640 && window.innerHeight > window.innerWidth);
    };

    updateDeviceState();
    window.addEventListener('resize', updateDeviceState);
    return () => window.removeEventListener('resize', updateDeviceState);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const sound = new SoundEngine();
    soundRef.current = sound;
    setMuted(sound.isMuted());

    const engine = new RunnerEngine(
      canvas,
      sound,
      (snapshot) => setHud(snapshot),
      (nextPhase) => setPhase(nextPhase)
    );
    engineRef.current = engine;
    setSelectedCharacter(engine.getCharacterId());
    setSelectedDifficulty(engine.getDifficultyId());
    engine.startLoop();

    const activeTouches = activeTouchesRef.current;
    const handleResize = () => engine.resize();
    const handleBlur = () => {
      activeTouches.clear();
      engine.clearInputs();
    };
    const handleVisibility = () => {
      if (document.hidden && engine.getPhase() === 'PLAYING') {
        activeTouches.clear();
        engine.pauseGame();
      }
    };

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
      resizeObserver = new ResizeObserver(() => engine.resize());
      resizeObserver.observe(canvas.parentElement);
    }

    window.addEventListener('resize', handleResize);
    window.addEventListener('blur', handleBlur);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('blur', handleBlur);
      document.removeEventListener('visibilitychange', handleVisibility);
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  const handleToggleMute = useCallback(() => {
    const sound = soundRef.current;
    if (!sound) return;
    const nextMuted = sound.toggleMute();
    setMuted(nextMuted);
  }, []);

  const handleSelectCharacter = useCallback((id: CharacterId) => {
    setSelectedCharacter(id);
    engineRef.current?.setCharacter(id);
  }, []);

  const handleSelectDifficulty = useCallback((id: DifficultyId) => {
    setSelectedDifficulty(id);
    engineRef.current?.setDifficulty(id);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const engine = engineRef.current;
      if (!engine) return;

      const currentPhase = engine.getPhase();

      if (e.code === 'KeyM') {
        e.preventDefault();
        handleToggleMute();
        return;
      }

      if (e.code === 'Escape' || e.code === 'KeyP') {
        e.preventDefault();
        if (currentPhase === 'PLAYING') {
          engine.pauseGame();
        } else if (currentPhase === 'PAUSED') {
          engine.resumeGame();
        }
        return;
      }

      if (currentPhase === 'TITLE_MENU') {
        if (e.code === 'Digit1') {
          handleSelectCharacter('strider');
          return;
        }
        if (e.code === 'Digit2') {
          handleSelectCharacter('solaris');
          return;
        }
        if (e.code === 'Digit3') {
          handleSelectCharacter('vespera');
          return;
        }
        if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
          e.preventDefault();
          const idx = CHARACTER_ORDER.indexOf(engine.getCharacterId());
          const nextIdx =
            e.code === 'ArrowRight'
              ? (idx + 1) % CHARACTER_ORDER.length
              : (idx - 1 + CHARACTER_ORDER.length) % CHARACTER_ORDER.length;
          handleSelectCharacter(CHARACTER_ORDER[nextIdx]);
          return;
        }
      }

      if (currentPhase === 'TITLE_MENU' || currentPhase === 'GAME_OVER') {
        if (e.code === 'Space' || e.code === 'Enter') {
          if (!e.repeat) {
            e.preventDefault();
            engine.startGame();
          }
        }
        return;
      }

      if (currentPhase === 'PAUSED') {
        if (e.code === 'Enter') {
          e.preventDefault();
          engine.resumeGame();
        }
        return;
      }

      // PLAYING controls
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        if (!e.repeat) {
          engine.pressJump();
        }
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        engine.pressSlide(true);
      } else if (
        e.code === 'ShiftLeft' ||
        e.code === 'ShiftRight' ||
        e.code === 'ArrowRight' ||
        e.code === 'KeyD'
      ) {
        e.preventDefault();
        if (!e.repeat) {
          engine.pressDash();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const engine = engineRef.current;
      if (!engine) return;

      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        engine.releaseJump();
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        engine.pressSlide(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [handleSelectCharacter, handleToggleMute]);

  const handleStart = useCallback(() => {
    activeTouchesRef.current.clear();
    engineRef.current?.startGame();
  }, []);

  const handleResume = useCallback(() => {
    activeTouchesRef.current.clear();
    engineRef.current?.resumeGame();
  }, []);

  const handleReturnTitle = useCallback(() => {
    activeTouchesRef.current.clear();
    engineRef.current?.returnToTitle();
  }, []);

  const handlePause = useCallback(() => {
    activeTouchesRef.current.clear();
    engineRef.current?.pauseGame();
  }, []);

  const showPortraitBanner = isNarrowPortrait && !portraitDismissed && phase !== 'PAUSED' && phase !== 'GAME_OVER';

  return (
    <main className="relative h-[100dvh] w-[100dvw] overflow-hidden bg-slate-950 select-none touch-none">
      {/* Isolated Canvas Mount with Split-Screen Multi-Touch & Gesture Support */}
      <div
        className="h-full w-full touch-none"
        onTouchStart={(e) => {
          setIsTouchDevice(true);
          if (phase !== 'PLAYING') return;

          const midX = window.innerWidth * 0.5;
          for (let i = 0; i < e.changedTouches.length; i++) {
            const t = e.changedTouches[i];
            const side: 'left' | 'right' = t.clientX < midX ? 'left' : 'right';
            activeTouchesRef.current.set(t.identifier, {
              startX: t.clientX,
              startY: t.clientY,
              side,
              triggeredGesture: false,
              slidingActive: false,
            });
            if (side === 'left') {
              engineRef.current?.pressJump();
            }
          }
        }}
        onTouchMove={(e) => {
          if (phase !== 'PLAYING') return;
          for (let i = 0; i < e.changedTouches.length; i++) {
            const t = e.changedTouches[i];
            const state = activeTouchesRef.current.get(t.identifier);
            if (!state || state.side !== 'right' || state.triggeredGesture) continue;

            const dx = t.clientX - state.startX;
            const dy = t.clientY - state.startY;

            if (dy > 26 && Math.abs(dy) >= Math.abs(dx)) {
              state.triggeredGesture = true;
              state.slidingActive = true;
              engineRef.current?.pressSlide(true);
            } else if (dx > 32 && Math.abs(dx) > Math.abs(dy)) {
              state.triggeredGesture = true;
              engineRef.current?.pressDash();
            }
          }
        }}
        onTouchEnd={(e) => {
          for (let i = 0; i < e.changedTouches.length; i++) {
            const t = e.changedTouches[i];
            const state = activeTouchesRef.current.get(t.identifier);
            activeTouchesRef.current.delete(t.identifier);

            if (state?.side === 'left') {
              const anyLeftActive = Array.from(activeTouchesRef.current.values()).some(
                (item) => item.side === 'left'
              );
              if (!anyLeftActive) {
                engineRef.current?.releaseJump();
              }
            } else if (state?.slidingActive) {
              const anySlideActive = Array.from(activeTouchesRef.current.values()).some(
                (item) => item.slidingActive
              );
              if (!anySlideActive) {
                engineRef.current?.pressSlide(false);
              }
            }
          }
        }}
        onTouchCancel={(e) => {
          for (let i = 0; i < e.changedTouches.length; i++) {
            const t = e.changedTouches[i];
            const state = activeTouchesRef.current.get(t.identifier);
            activeTouchesRef.current.delete(t.identifier);
            if (state?.side === 'left') {
              engineRef.current?.releaseJump();
            } else if (state?.slidingActive) {
              engineRef.current?.pressSlide(false);
            }
          }
        }}
        onPointerDown={(e) => {
          if (phase === 'PLAYING' && e.pointerType === 'mouse') {
            engineRef.current?.pressJump();
          }
        }}
        onPointerUp={(e) => {
          if (phase === 'PLAYING' && e.pointerType === 'mouse') {
            engineRef.current?.releaseJump();
          }
        }}
      >
        <canvas ref={canvasRef} className="block h-full w-full" />
      </div>

      {/* Gentle Dismissible Portrait Orientation Banner */}
      {showPortraitBanner && (
        <div className="pointer-events-none absolute top-3 inset-x-3 z-30 flex justify-center">
          <div className="pointer-events-auto flex items-center gap-2 rounded-md bg-slate-950/85 border border-amber-400/40 px-3 py-1.5 text-xs font-medium text-amber-100 shadow-lg">
            <RotateCw className="h-3.5 w-3.5 text-amber-300 shrink-0" />
            <span>Rotate to Landscape for Best View</span>
            <button
              type="button"
              onClick={() => setPortraitDismissed(true)}
              aria-label="Dismiss orientation hint"
              className="ml-1 rounded p-0.5 text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {phase === 'PLAYING' && (
        <GameHud
          hud={hud}
          muted={muted}
          isTouchDevice={isTouchDevice}
          onPause={handlePause}
          onToggleMute={handleToggleMute}
          onJumpPress={() => engineRef.current?.pressJump()}
          onJumpRelease={() => engineRef.current?.releaseJump()}
          onSlidePress={() => engineRef.current?.pressSlide(true)}
          onSlideRelease={() => engineRef.current?.pressSlide(false)}
          onDashPress={() => engineRef.current?.pressDash()}
        />
      )}

      <GameOverlays
        phase={phase}
        hud={hud}
        muted={muted}
        isTouchDevice={isTouchDevice}
        selectedCharacter={selectedCharacter}
        selectedDifficulty={selectedDifficulty}
        onSelectCharacter={handleSelectCharacter}
        onSelectDifficulty={handleSelectDifficulty}
        onStart={handleStart}
        onResume={handleResume}
        onRestart={handleStart}
        onReturnTitle={handleReturnTitle}
        onToggleMute={handleToggleMute}
      />
    </main>
  );
}
