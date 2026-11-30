/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { GameOverlays } from './components/GameOverlays';
import { SoundEngine } from './game/audio';
import { RunnerEngine } from './game/engine';
import { CharacterId, GamePhase, HudSnapshot } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  distance: 0,
  bestDistance: 0,
  score: 0,
  shards: 0,
  shardStreak: 0,
  combo: 1,
  hasShield: false,
  magnetRatio: 0,
  dashRatio: 1,
  biomeLabel: 'Dusk Phase',
  characterId: 'strider',
  isNewBest: false,
  deathReason: '',
};

const CHARACTER_ORDER: CharacterId[] = ['strider', 'solaris', 'vespera'];

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<RunnerEngine | null>(null);
  const soundRef = useRef<SoundEngine | null>(null);
  const touchStartYRef = useRef<number | null>(null);

  const [phase, setPhase] = useState<GamePhase>('TITLE_MENU');
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [selectedCharacter, setSelectedCharacter] = useState<CharacterId>('strider');
  const [muted, setMuted] = useState<boolean>(() => {
    try {
      return localStorage.getItem('suncrest_run_muted') === 'true';
    } catch {
      return false;
    }
  });
  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(false);

  useEffect(() => {
    const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    setIsTouchDevice(coarse || 'ontouchstart' in window);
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
    engine.startLoop();

    const handleResize = () => engine.resize();
    const handleBlur = () => {
      engine.clearInputs();
    };
    const handleVisibility = () => {
      if (document.hidden && engine.getPhase() === 'PLAYING') {
        engine.pauseGame();
      }
    };

    window.addEventListener('resize', handleResize);
    window.addEventListener('blur', handleBlur);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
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
    engineRef.current?.startGame();
  }, []);

  const handleResume = useCallback(() => {
    engineRef.current?.resumeGame();
  }, []);

  const handleReturnTitle = useCallback(() => {
    engineRef.current?.returnToTitle();
  }, []);

  const handlePause = useCallback(() => {
    engineRef.current?.pauseGame();
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-slate-950">
      <div
        className="h-full w-full"
        onTouchStart={(e) => {
          setIsTouchDevice(true);
          if (phase !== 'PLAYING') return;
          const touch = e.touches[0];
          if (touch) {
            touchStartYRef.current = touch.clientY;
          }
        }}
        onTouchMove={(e) => {
          if (phase !== 'PLAYING' || touchStartYRef.current === null) return;
          const touch = e.touches[0];
          if (touch && touch.clientY - touchStartYRef.current > 28) {
            engineRef.current?.pressSlide(true);
          }
        }}
        onTouchEnd={() => {
          touchStartYRef.current = null;
          engineRef.current?.pressSlide(false);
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
        selectedCharacter={selectedCharacter}
        onSelectCharacter={handleSelectCharacter}
        onStart={handleStart}
        onResume={handleResume}
        onRestart={handleStart}
        onReturnTitle={handleReturnTitle}
        onToggleMute={handleToggleMute}
      />
    </main>
  );
}
