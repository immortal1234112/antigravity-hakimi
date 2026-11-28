import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  PEEK_ASPECT_RATIO,
  PEEK_SPRITES,
  PET_ACTIONS,
  PET_ACTION_MAP,
  type DockEdge,
  type PeekPose,
  type PetAction,
} from '../types/pet';
import { playPetSfx } from '../utils/sfx';
import { PetParticles, type BurstParticle } from './PetParticles';

interface CyberPetProps {
  action: PetAction;
  onActionChange: (next: PetAction) => void;
  size: number;
  autoMode: boolean;
  muted: boolean;
  customImageUrl: string | null;
  onCustomImageDrop?: (url: string) => void;
  position: { x: number; y: number };
  onPositionChange: (pos: { x: number; y: number }) => void;
  draggable?: boolean;
  containerRef?: React.RefObject<HTMLDivElement | null>;
  onWindowDrag?: (phase: 'start' | 'move' | 'end', screenX: number, screenY: number) => void;
  onDragActiveChange?: (dragging: boolean) => void;
  dockEdge?: DockEdge;
  onDockEdgeChange?: (edge: DockEdge) => void;
  onEdgeHintChange?: (edge: DockEdge) => void;
  peekAlertNonce?: number;
}

export const CyberPet: React.FC<CyberPetProps> = ({
  action,
  onActionChange,
  size,
  autoMode,
  muted,
  customImageUrl,
  onCustomImageDrop,
  position,
  onPositionChange,
  draggable = true,
  containerRef,
  onWindowDrag,
  onDragActiveChange,
  dockEdge = 'none',
  onDockEdgeChange,
  onEdgeHintChange,
  peekAlertNonce = 0,
}) => {
  const [temporaryAction, setTemporaryAction] = useState<PetAction | null>(null);
  const [impulseClass, setImpulseClass] = useState<string>('');
  const [impulseKey, setImpulseKey] = useState<number>(0);
  const [bursts, setBursts] = useState<BurstParticle[]>([]);
  const [tilt, setTilt] = useState<{ rx: number; ry: number; tx: number }>({ rx: 0, ry: 0, tx: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragTiltDeg, setDragTiltDeg] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [peekPose, setPeekPose] = useState<PeekPose>('rest');
  const [clickWaveOverride, setClickWaveOverride] = useState(false);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const lastActivityRef = useRef<number>(Date.now());
  const clickTimesRef = useRef<number[]>([]);
  const tempTimerRef = useRef<number | null>(null);
  const clickTimerRef = useRef<number | null>(null);
  const clickWaveTimerRef = useRef<number | null>(null);
  const prevActionRef = useRef<PetAction>(action);
  const prevDockEdgeRef = useRef<DockEdge>(dockEdge);
  const lastPosRef = useRef<{ x: number; y: number }>(position);
  const lastEdgeHintRef = useRef<DockEdge>('none');

  const dragStateRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startPosX: number;
    startPosY: number;
    lastClientX: number;
    lastScreenX: number;
    moved: boolean;
  } | null>(null);

  const isDocked = !isDragging && dockEdge !== 'none';
  const activeDockEdge: DockEdge = isDragging ? 'none' : dockEdge;
  const effectivePeekPose: PeekPose = isHovered || clickWaveOverride ? 'wave' : peekPose;
  const displayAction: PetAction = isDragging ? 'poke' : (temporaryAction ?? action);
  const meta = PET_ACTION_MAP[displayAction];

  // Preload all 6 character sprites and 4 edge-peek sprites once for zero-flicker swaps
  useEffect(() => {
    const urls = [
      ...PET_ACTIONS.map((item) => item.spritePath),
      ...Object.values(PEEK_SPRITES).flatMap((pair) => [pair.rest, pair.wave]),
    ];
    urls.forEach((src) => {
      const img = new Image();
      img.src = src;
    });
  }, []);

  const triggerImpulse = useCallback((cls: string) => {
    setImpulseClass(cls);
    setImpulseKey((k) => k + 1);
  }, []);

  const spawnBurst = useCallback((kind: BurstParticle['kind'], count = 6) => {
    const palette =
      kind === 'heart'
        ? ['#f472b6', '#fb7185', '#ffd580']
        : kind === 'ban'
        ? ['#fb7185', '#f43f5e', '#ffd580']
        : ['#ffd580', '#a78bfa', '#7da0ff'];

    const items: BurstParticle[] = Array.from({ length: count }, (_, idx) => {
      const angle = (Math.PI * 2 * idx) / count + (Math.random() - 0.5) * 0.5;
      const dist = 36 + Math.random() * 44;
      return {
        id: Date.now() + Math.random() + idx,
        kind,
        tx: Math.round(Math.cos(angle) * dist),
        ty: Math.round(Math.sin(angle) * dist - 14),
        rot: Math.round((Math.random() - 0.5) * 90),
        color: palette[idx % palette.length],
      };
    });

    setBursts((prev) => [...prev.slice(-14), ...items]);
    window.setTimeout(() => {
      const ids = new Set(items.map((i) => i.id));
      setBursts((prev) => prev.filter((p) => !ids.has(p.id)));
    }, 780);
  }, []);

  useEffect(() => {
    if (prevActionRef.current !== action) {
      prevActionRef.current = action;
      lastActivityRef.current = Date.now();
      setTemporaryAction(null);
      if (dockEdge !== 'none') return;
      if (action === 'ban') {
        triggerImpulse('pet-impulse-slam');
        spawnBurst('ban', 6);
      } else if (action === 'poke' || action === 'wink') {
        triggerImpulse('pet-impulse-jelly');
        spawnBurst(action === 'wink' ? 'heart' : 'star', 5);
      }
    }
  }, [action, dockEdge, spawnBurst, triggerImpulse]);

  useEffect(() => {
    if (prevDockEdgeRef.current !== dockEdge) {
      prevDockEdgeRef.current = dockEdge;
      if (dockEdge === 'left' || dockEdge === 'right') {
        setTemporaryAction(null);
        setClickWaveOverride(false);
        setPeekPose('rest');
        triggerImpulse(`pet-impulse-dock-${dockEdge}`);
        spawnBurst('heart', 5);
        playPetSfx('peek', muted);
      } else {
        setClickWaveOverride(false);
        setPeekPose('rest');
      }
    }
  }, [dockEdge, muted, spawnBurst, triggerImpulse]);

  useEffect(() => {
    if (!isDocked) return;

    const delay =
      peekPose === 'rest'
        ? 3400 + Math.random() * 1600
        : 2100 + Math.random() * 700;
    const timer = window.setTimeout(() => {
      setPeekPose((current) => (current === 'rest' ? 'wave' : 'rest'));
    }, delay);

    return () => {
      window.clearTimeout(timer);
    };
  }, [isDocked, peekPose]);

  useEffect(() => {
    if (!autoMode || dockEdge !== 'none') return;

    let emoteTimer: number | null = null;
    let emoteResetTimer: number | null = null;
    let sleepCheckTimer: number | null = null;

    const scheduleEmote = () => {
      const delay = 4500 + Math.random() * 2600;
      emoteTimer = window.setTimeout(() => {
        if (action === 'idle' && !isDragging && !temporaryAction) {
          setTemporaryAction('wink');
          if (emoteResetTimer) window.clearTimeout(emoteResetTimer);
          emoteResetTimer = window.setTimeout(() => {
            setTemporaryAction((curr) => (curr === 'wink' ? null : curr));
          }, 950);
        }
        scheduleEmote();
      }, delay);
    };

    scheduleEmote();

    sleepCheckTimer = window.setInterval(() => {
      if (
        action === 'idle' &&
        !isDragging &&
        !temporaryAction &&
        Date.now() - lastActivityRef.current > 35000
      ) {
        onActionChange('sleep');
      }
    }, 3000);

    return () => {
      if (emoteTimer) window.clearTimeout(emoteTimer);
      if (emoteResetTimer) window.clearTimeout(emoteResetTimer);
      if (sleepCheckTimer) window.clearInterval(sleepCheckTimer);
    };
  }, [action, autoMode, dockEdge, isDragging, onActionChange, temporaryAction]);

  useEffect(() => {
    return () => {
      if (tempTimerRef.current) window.clearTimeout(tempTimerRef.current);
      if (clickTimerRef.current) window.clearTimeout(clickTimerRef.current);
      if (clickWaveTimerRef.current) window.clearTimeout(clickWaveTimerRef.current);
    };
  }, []);

  const flashPeekWave = useCallback((durationMs = 1800) => {
    if (clickWaveTimerRef.current) window.clearTimeout(clickWaveTimerRef.current);
    setClickWaveOverride(true);
    clickWaveTimerRef.current = window.setTimeout(() => {
      setClickWaveOverride(false);
    }, durationMs);
  }, []);

  useEffect(() => {
    if (!peekAlertNonce) return;
    if (dockEdge !== 'none') {
      flashPeekWave(4500);
      triggerImpulse(`pet-impulse-peek-${dockEdge}`);
      spawnBurst('spark', 6);
    } else {
      triggerImpulse('pet-impulse-jelly');
      spawnBurst('spark', 6);
    }
  }, [peekAlertNonce, dockEdge, flashPeekWave, spawnBurst, triggerImpulse]);

  const flashTemporary = useCallback((next: PetAction, durationMs: number) => {
    if (tempTimerRef.current) window.clearTimeout(tempTimerRef.current);
    setTemporaryAction(next);
    tempTimerRef.current = window.setTimeout(() => {
      setTemporaryAction(null);
    }, durationMs);
  }, []);

  const handleSinglePoke = useCallback(() => {
    const now = Date.now();
    lastActivityRef.current = now;

    if (dockEdge !== 'none') {
      flashPeekWave(1800);
      triggerImpulse(`pet-impulse-peek-${dockEdge}`);
      spawnBurst('star', 6);
      playPetSfx('wink', muted);
      return;
    }

    clickTimesRef.current = [...clickTimesRef.current.filter((t) => now - t < 2000), now];

    if (action === 'sleep') {
      onActionChange('idle');
      flashTemporary('poke', 1100);
      triggerImpulse('pet-impulse-jelly');
      spawnBurst('spark', 6);
      playPetSfx('poke', muted);
      return;
    }

    if (clickTimesRef.current.length >= 3) {
      clickTimesRef.current = [];
      flashTemporary('poke', 1650);
      triggerImpulse('pet-impulse-jelly');
      spawnBurst('spark', 8);
      playPetSfx('poke', muted);
    } else {
      flashTemporary('wink', 1000);
      triggerImpulse('pet-impulse-jelly');
      spawnBurst('star', 6);
      playPetSfx('wink', muted);
    }
  }, [action, dockEdge, flashPeekWave, flashTemporary, muted, onActionChange, spawnBurst, triggerImpulse]);

  const handleDoublePet = useCallback(() => {
    lastActivityRef.current = Date.now();
    clickTimesRef.current = [];

    if (dockEdge !== 'none') {
      flashPeekWave(2200);
      triggerImpulse(`pet-impulse-peek-${dockEdge}`);
      spawnBurst('heart', 9);
      playPetSfx('pet', muted);
      return;
    }

    if (action === 'sleep') {
      onActionChange('idle');
    }
    flashTemporary('wink', 1500);
    triggerImpulse('pet-impulse-jelly');
    spawnBurst('heart', 9);
    playPetSfx('pet', muted);
  }, [action, dockEdge, flashPeekWave, flashTemporary, muted, onActionChange, spawnBurst, triggerImpulse]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    lastActivityRef.current = Date.now();
    e.currentTarget.setPointerCapture(e.pointerId);
    lastPosRef.current = { x: position.x, y: position.y };
    lastEdgeHintRef.current = 'none';
    dragStateRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPosX: position.x,
      startPosY: position.y,
      lastClientX: e.clientX,
      lastScreenX: e.screenX,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (drag && drag.pointerId === e.pointerId) {
      const dx = e.clientX - drag.startClientX;
      const dy = e.clientY - drag.startClientY;
      const canDrag = draggable || Boolean(onWindowDrag);
      if (!drag.moved && Math.hypot(dx, dy) > 6) {
        drag.moved = true;
        if (canDrag) {
          setIsDragging(true);
          onDragActiveChange?.(true);
          if (dockEdge !== 'none') {
            onDockEdgeChange?.('none');
          }
          onWindowDrag?.('start', drag.startClientX, drag.startClientY);
        }
      }
      if (drag.moved && onWindowDrag) {
        const vx = e.screenX - drag.lastScreenX;
        drag.lastScreenX = e.screenX;
        setDragTiltDeg(Math.max(-16, Math.min(16, vx * 1.45)));
        onWindowDrag('move', e.screenX, e.screenY);
        return;
      }
      if (drag.moved && draggable) {
        const vx = e.clientX - drag.lastClientX;
        drag.lastClientX = e.clientX;
        setDragTiltDeg(Math.max(-16, Math.min(16, vx * 1.45)));

        let nextX = drag.startPosX + dx;
        let nextY = drag.startPosY + dy;

        if (containerRef?.current) {
          const rect = containerRef.current.getBoundingClientRect();
          const dockW = Math.round(size * PEEK_ASPECT_RATIO);
          const maxDragX = Math.max(40, rect.width / 2 - dockW / 2);
          const maxY = Math.max(40, rect.height / 2 - size * 0.42);
          nextX = Math.max(-maxDragX, Math.min(maxDragX, nextX));
          nextY = Math.max(-maxY, Math.min(maxY, nextY));

          const leftGap = rect.width / 2 + nextX - size / 2;
          const rightGap = rect.width / 2 - nextX - size / 2;
          const hint: DockEdge = leftGap <= 28 ? 'left' : rightGap <= 28 ? 'right' : 'none';
          if (hint !== lastEdgeHintRef.current) {
            lastEdgeHintRef.current = hint;
            onEdgeHintChange?.(hint);
          }
        }

        lastPosRef.current = { x: nextX, y: nextY };
        onPositionChange({ x: nextX, y: nextY });
      }
      return;
    }

    if (isDocked) {
      setTilt({ rx: 0, ry: 0, tx: 0 });
      return;
    }

    const rect = rootRef.current?.getBoundingClientRect();
    if (!rect) return;
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      rx: Number((-ny * 10).toFixed(2)),
      ry: Number((nx * 14).toFixed(2)),
      tx: Number((nx * 6).toFixed(2)),
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const wasMoved = drag.moved;
    dragStateRef.current = null;

    if (wasMoved && (draggable || onWindowDrag)) {
      setIsDragging(false);
      onDragActiveChange?.(false);
      setDragTiltDeg(0);

      if (onWindowDrag) {
        onWindowDrag('end', e.screenX, e.screenY);
      } else if (draggable && containerRef?.current) {
        if (lastEdgeHintRef.current !== 'none') {
          lastEdgeHintRef.current = 'none';
          onEdgeHintChange?.('none');
        }
        const rect = containerRef.current.getBoundingClientRect();
        const dockW = Math.round(size * PEEK_ASPECT_RATIO);
        const lastPos = lastPosRef.current;
        const leftGap = rect.width / 2 + lastPos.x - size / 2;
        const rightGap = rect.width / 2 - lastPos.x - size / 2;

        if (leftGap <= 28) {
          onPositionChange({ x: -(rect.width / 2 - dockW / 2), y: lastPos.y });
          onDockEdgeChange?.('left');
        } else if (rightGap <= 28) {
          onPositionChange({ x: rect.width / 2 - dockW / 2, y: lastPos.y });
          onDockEdgeChange?.('right');
        } else {
          const maxNormalX = Math.max(40, rect.width / 2 - size / 2);
          const clampedX = Math.max(-maxNormalX, Math.min(maxNormalX, lastPos.x));
          onPositionChange({ x: clampedX, y: lastPos.y });
          onDockEdgeChange?.('none');
        }
      }

      triggerImpulse('pet-impulse-land');
      playPetSfx('drop', muted);
      return;
    }

    if (e.detail >= 2) {
      if (clickTimerRef.current) {
        window.clearTimeout(clickTimerRef.current);
        clickTimerRef.current = null;
      }
      handleDoublePet();
    } else {
      if (clickTimerRef.current) window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = window.setTimeout(() => {
        clickTimerRef.current = null;
        handleSinglePoke();
      }, 210);
    }
  };

  const handlePointerLeave = () => {
    setIsHovered(false);
    setTilt({ rx: 0, ry: 0, tx: 0 });
  };

  const handleDropFile = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (!file || !file.type.startsWith('image/') || !onCustomImageDrop) return;
    const url = URL.createObjectURL(file);
    onCustomImageDrop(url);
    spawnBurst('star', 8);
  };

  const spriteSrc =
    customImageUrl ??
    (isDocked && (activeDockEdge === 'left' || activeDockEdge === 'right')
      ? PEEK_SPRITES[activeDockEdge][effectivePeekPose]
      : meta.spritePath);

  const idleClass = isDragging
    ? ''
    : isDocked
    ? `pet-anim-peek-${activeDockEdge}${effectivePeekPose === 'wave' ? '-wave' : ''}`
    : `pet-anim-${displayAction}`;

  const petWidth = isDocked ? Math.round(size * PEEK_ASPECT_RATIO) : size;
  const ariaStateLabel = isDocked
    ? `${activeDockEdge === 'left' ? '左侧' : '右侧'}贴边偷看`
    : meta.zhLabel;

  return (
    <div
      ref={rootRef}
      role="button"
      tabIndex={0}
      aria-label={`星辰哈基米 - ${ariaStateLabel}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        const wasMoved = Boolean(dragStateRef.current?.moved);
        dragStateRef.current = null;
        setIsDragging(false);
        onDragActiveChange?.(false);
        setDragTiltDeg(0);
        if (wasMoved) {
          onWindowDrag?.('end', 0, 0);
          if (lastEdgeHintRef.current !== 'none') {
            lastEdgeHintRef.current = 'none';
            onEdgeHintChange?.('none');
          }
        }
      }}
      onPointerEnter={() => setIsHovered(true)}
      onPointerLeave={handlePointerLeave}
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDropFile}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleSinglePoke();
        }
      }}
      className="pet-root"
      style={{
        width: petWidth,
        height: size,
        transform: `translate3d(${position.x}px, ${position.y - (isDragging ? 14 : 0)}px, 0)`,
        transition: isDragging ? 'none' : 'transform 0.28s cubic-bezier(0.22, 1, 0.36, 1)',
        touchAction: 'none',
        cursor: draggable || onWindowDrag ? (isDragging ? 'grabbing' : 'grab') : 'pointer',
      }}
    >
      <div
        className="pet-aura"
        style={{
          background: meta.glowColor,
          opacity: isDocked ? 0 : isHovered || isDragging || displayAction === 'ban' ? 0.68 : 0.28,
          transform: isDragging ? 'scale(1.08)' : 'scale(0.92)',
        }}
      />

      <div
        className="pet-shadow"
        style={{
          width: isDragging ? size * 0.44 : size * 0.62,
          height: isDragging ? 12 : 18,
          opacity: isDocked ? 0 : isDragging ? 0.35 : 0.65,
        }}
      />

      <div
        className="pet-tilt-layer"
        style={{
          transform: `perspective(760px) rotateX(${isDragging || isDocked ? 0 : tilt.rx}deg) rotateY(${
            isDragging || isDocked ? 0 : tilt.ry
          }deg) translateX(${isDragging || isDocked ? 0 : tilt.tx}px) rotate(${dragTiltDeg}deg)`,
          transition: isDragging ? 'transform 0.08s linear' : 'transform 0.25s ease-out',
        }}
      >
        <div key={impulseKey} className={`pet-full-box ${impulseClass}`}>
          <div className={`pet-full-box ${idleClass}`}>
            <img
              src={spriteSrc}
              alt={`星辰哈基米 - ${ariaStateLabel}`}
              draggable={false}
              className={`pet-sprite-img ${isDocked ? `is-dock-${activeDockEdge}` : ''}`}
              style={{
                filter: isHovered
                  ? `drop-shadow(0 0 12px ${meta.glowColor}) drop-shadow(0 10px 16px rgba(10, 8, 28, 0.48))`
                  : 'drop-shadow(0 10px 16px rgba(10, 8, 28, 0.42))',
              }}
            />

            <PetParticles
              action={displayAction}
              isDragging={isDragging}
              bursts={bursts}
              dockEdge={activeDockEdge}
              peekPose={effectivePeekPose}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
