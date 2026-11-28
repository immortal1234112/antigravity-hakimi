import React from 'react';
import type { DockEdge, PeekPose, PetAction } from '../types/pet';

export interface BurstParticle {
  id: number;
  kind: 'star' | 'heart' | 'spark' | 'ban';
  tx: number;
  ty: number;
  rot: number;
  color: string;
}

interface PetParticlesProps {
  action: PetAction;
  isDragging: boolean;
  bursts: BurstParticle[];
  dockEdge?: DockEdge;
  peekPose?: PeekPose;
}

function FourPointStar({ size = 14, color = '#ffd580' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 1.5L14.6 9.4L22.5 12L14.6 14.6L12 22.5L9.4 14.6L1.5 12L9.4 9.4L12 1.5Z"
        fill={color}
      />
    </svg>
  );
}

function MiniHeart({ size = 14, color = '#f472b6' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={color} aria-hidden="true">
      <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
    </svg>
  );
}

export const PetParticles: React.FC<PetParticlesProps> = ({
  action,
  isDragging,
  bursts,
  dockEdge = 'none',
  peekPose = 'rest',
}) => {
  const effectiveAction: PetAction = isDragging ? 'poke' : action;
  const isDocked = !isDragging && dockEdge !== 'none';
  const openSide = dockEdge === 'left' ? 'right' : 'left';

  return (
    <div className="particles-layer">
      {isDocked && (
        <>
          <span
            style={{
              position: 'absolute',
              top: '14%',
              [openSide]: '-14px',
              animation: 'particle-peek-heart 2.4s ease-in-out infinite',
            }}
          >
            <MiniHeart size={13} color="#f472b6" />
          </span>
          <span
            style={{
              position: 'absolute',
              top: '26%',
              [openSide]: '-22px',
              animation: 'particle-twinkle 2.2s ease-in-out infinite',
            }}
          >
            <FourPointStar size={14} color="#c4b5fd" />
          </span>
          <span
            style={{
              position: 'absolute',
              top: '36%',
              [openSide]: '-8px',
              animation: 'particle-twinkle 2.7s ease-in-out 0.7s infinite',
            }}
          >
            <FourPointStar size={11} color="#a5b4fc" />
          </span>
          <span
            style={{
              position: 'absolute',
              top: '44%',
              [openSide]: '-24px',
              animation: 'particle-twinkle 3.1s ease-in-out 1.3s infinite',
            }}
          >
            <FourPointStar size={16} color="#e9d5ff" />
          </span>
          <span
            style={{
              position: 'absolute',
              top: '54%',
              [openSide]: '-10px',
              width: 5,
              height: 5,
              borderRadius: 999,
              backgroundColor: '#c4b5fd',
              boxShadow: '0 0 8px rgba(196, 181, 253, 0.85)',
              animation: 'particle-twinkle 2s ease-in-out 0.4s infinite',
            }}
          />
          {peekPose === 'wave' && (
            <span
              style={{
                position: 'absolute',
                top: '8%',
                [openSide]: '-2px',
                animation: 'particle-float-up 1.9s ease-out infinite',
              }}
            >
              <FourPointStar size={13} color="#ffd580" />
            </span>
          )}
        </>
      )}

      {!isDocked && effectiveAction === 'idle' && (
        <>
          <span
            style={{
              position: 'absolute',
              top: '10%',
              left: '8%',
              animation: 'particle-twinkle 2.8s ease-in-out infinite',
            }}
          >
            <FourPointStar size={14} color="#ffd580" />
          </span>
          <span
            style={{
              position: 'absolute',
              top: '18%',
              right: '6%',
              animation: 'particle-twinkle 3.4s ease-in-out 1.1s infinite',
            }}
          >
            <FourPointStar size={11} color="#a78bfa" />
          </span>
        </>
      )}

      {!isDocked && effectiveAction === 'wink' && (
        <>
          <span
            style={{
              position: 'absolute',
              top: '6%',
              left: '10%',
              animation: 'particle-float-up 2.1s ease-out infinite',
            }}
          >
            <FourPointStar size={16} color="#ffd580" />
          </span>
          <span
            style={{
              position: 'absolute',
              top: '12%',
              right: '8%',
              animation: 'particle-float-up 2.4s ease-out 0.6s infinite',
            }}
          >
            <MiniHeart size={13} color="#f472b6" />
          </span>
          <span
            style={{
              position: 'absolute',
              top: '28%',
              right: '2%',
              animation: 'particle-twinkle 1.6s ease-in-out infinite',
            }}
          >
            <FourPointStar size={12} color="#7da0ff" />
          </span>
        </>
      )}

      {!isDocked && effectiveAction === 'coding' && (
        <>
          <span
            style={{
              position: 'absolute',
              top: '16%',
              left: '4%',
              padding: '2px 6px',
              borderRadius: '6px',
              border: '1px solid rgba(196, 181, 253, 0.42)',
              background: 'rgba(46, 16, 101, 0.72)',
              color: '#ddd6fe',
              fontFamily: 'ui-monospace, monospace',
              fontSize: '10px',
              fontWeight: 700,
              animation: 'particle-float-up 2.6s ease-out infinite',
            }}
          >
            &lt;/&gt;
          </span>
          <span
            style={{
              position: 'absolute',
              top: '10%',
              right: '4%',
              padding: '2px 6px',
              borderRadius: '6px',
              border: '1px solid rgba(165, 180, 252, 0.42)',
              background: 'rgba(30, 27, 75, 0.72)',
              color: '#bae6fd',
              fontFamily: 'ui-monospace, monospace',
              fontSize: '10px',
              fontWeight: 700,
              animation: 'particle-float-up 2.8s ease-out 0.9s infinite',
            }}
          >
            {'{ }'}
          </span>
          <span
            style={{
              position: 'absolute',
              top: '42%',
              left: '0%',
              animation: 'particle-twinkle 1.4s ease-in-out infinite',
            }}
          >
            <FourPointStar size={11} color="#a78bfa" />
          </span>
        </>
      )}

      {!isDocked && effectiveAction === 'poke' && (
        <>
          <span
            style={{
              position: 'absolute',
              top: '4%',
              left: '12%',
              fontFamily: 'ui-monospace, monospace',
              fontSize: '13px',
              fontWeight: 900,
              color: '#f472b6',
              textShadow: '0 2px 6px rgba(0,0,0,0.45)',
              animation: 'particle-twinkle 0.7s ease-in-out infinite',
            }}
          >
            //
          </span>
          <span
            style={{
              position: 'absolute',
              top: '6%',
              right: '12%',
              fontFamily: 'ui-monospace, monospace',
              fontSize: '15px',
              fontWeight: 900,
              color: '#fcd34d',
              textShadow: '0 2px 6px rgba(0,0,0,0.45)',
              animation: 'particle-twinkle 0.6s ease-in-out 0.2s infinite',
            }}
          >
            !
          </span>
        </>
      )}

      {!isDocked && effectiveAction === 'ban' && (
        <>
          <span
            style={{
              position: 'absolute',
              inset: '14px',
              borderRadius: '999px',
              border: '2px solid rgba(251, 113, 133, 0.55)',
              animation: 'ban-ring-pulse 1.5s ease-out infinite',
            }}
          />
          <span
            style={{
              position: 'absolute',
              top: '8%',
              left: '4%',
              padding: '2px 6px',
              borderRadius: '4px',
              background: 'rgba(244, 63, 94, 0.88)',
              color: '#fff',
              fontFamily: 'ui-monospace, monospace',
              fontSize: '9px',
              fontWeight: 800,
              letterSpacing: '0.06em',
              boxShadow: '0 2px 8px rgba(244, 63, 94, 0.45)',
              animation: 'particle-twinkle 1.1s ease-in-out infinite',
            }}
          >
            BAN
          </span>
          <span
            style={{
              position: 'absolute',
              top: '14%',
              right: '4%',
              animation: 'particle-twinkle 1.3s ease-in-out 0.4s infinite',
            }}
          >
            <FourPointStar size={14} color="#fb7185" />
          </span>
        </>
      )}

      {!isDocked && effectiveAction === 'sleep' && (
        <>
          <span
            style={{
              position: 'absolute',
              top: '8%',
              right: '16%',
              fontFamily: 'ui-monospace, monospace',
              fontSize: '13px',
              fontWeight: 800,
              color: '#c7d2fe',
              textShadow: '0 2px 6px rgba(0,0,0,0.4)',
              animation: 'particle-zzz 2.8s ease-out infinite',
            }}
          >
            Z
          </span>
          <span
            style={{
              position: 'absolute',
              top: '4%',
              right: '10%',
              fontFamily: 'ui-monospace, monospace',
              fontSize: '14px',
              fontWeight: 800,
              color: '#ddd6fe',
              textShadow: '0 2px 6px rgba(0,0,0,0.4)',
              animation: 'particle-zzz 2.8s ease-out 0.9s infinite',
            }}
          >
            z
          </span>
          <span
            style={{
              position: 'absolute',
              top: '0%',
              right: '4%',
              fontFamily: 'ui-monospace, monospace',
              fontSize: '11px',
              fontWeight: 700,
              color: '#bae6fd',
              textShadow: '0 2px 6px rgba(0,0,0,0.4)',
              animation: 'particle-zzz 2.8s ease-out 1.8s infinite',
            }}
          >
            z
          </span>
        </>
      )}

      {bursts.map((b) => (
        <span
          key={b.id}
          style={
            {
              position: 'absolute',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
              '--tx': `${b.tx}px`,
              '--ty': `${b.ty}px`,
              '--rot': `${b.rot}deg`,
              animation: 'particle-burst 0.72s cubic-bezier(0.16, 1, 0.3, 1) forwards',
            } as React.CSSProperties
          }
        >
          {b.kind === 'heart' ? (
            <MiniHeart size={15} color={b.color} />
          ) : b.kind === 'ban' ? (
            <span
              style={{
                display: 'inline-block',
                width: '10px',
                height: '10px',
                transform: 'rotate(45deg)',
                borderRadius: '2px',
                backgroundColor: '#fb7185',
                boxShadow: '0 0 8px #fb7185',
              }}
            />
          ) : (
            <FourPointStar size={b.kind === 'spark' ? 12 : 16} color={b.color} />
          )}
        </span>
      ))}
    </div>
  );
};
