import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { BossArena } from './components/BossArena';
import { Cauldron } from './components/Cauldron';
import { CombatFX } from './components/CombatFX';
import { FXLayer } from './components/FXLayer';
import { GrimoireModal } from './components/GrimoireModal';
import { HandArea } from './components/HandArea';
import { PilePreviewModal } from './components/PilePreviewModal';
import { RestModal } from './components/RestModal';
import { ResultModal } from './components/ResultModal';
import { TitleScreen } from './components/TitleScreen';
import { TopBar } from './components/TopBar';
import { useGameStore } from './store/useGameStore';

export function App() {
  const phase = useGameStore((s) => s.phase);
  const barrageMessage = useGameStore((s) => s.barrageMessage);
  const floatingTexts = useGameStore((s) => s.floatingTexts);
  const [draggingCat, setDraggingCat] = useState<'material' | 'gu' | 'curse' | null>(null);
  const [isShaking, setIsShaking] = useState(false);
  const shakeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const handleShake = () => {
      setIsShaking(true);
      if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
      shakeTimerRef.current = setTimeout(() => {
        setIsShaking(false);
      }, 260);
    };

    window.addEventListener('cyber-fx-shake', handleShake);
    return () => {
      window.removeEventListener('cyber-fx-shake', handleShake);
      if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
    };
  }, []);

  const playerFloaters = floatingTexts.filter((f) => f.target === 'player');

  return (
    <>
      <FXLayer />
      <CombatFX />

      {phase === 'TITLE' ? (
        <TitleScreen />
      ) : (
        <div
          className={`relative h-screen w-screen overflow-hidden cyber-starfield flex flex-col justify-between ${
            isShaking ? 'fx-glitch-shake' : ''
          }`}
        >
          <div className="pointer-events-none absolute inset-0 cyber-grid opacity-45" />

          {/* Barrage Toast */}
          <div className="pointer-events-none fixed top-14 inset-x-0 z-40 flex justify-center px-4">
            <AnimatePresence>
              {barrageMessage && (
                <motion.div
                  key={barrageMessage.id}
                  initial={{ opacity: 0, y: -14, scale: 0.9 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -12 }}
                  className={`rounded-full border px-4 py-1.5 text-xs sm:text-sm font-black shadow-2xl backdrop-blur-md ${
                    barrageMessage.tone === 'explode'
                      ? 'border-rose-400 bg-rose-600/85 text-white'
                      : barrageMessage.tone === 'ban'
                        ? 'border-rose-300 bg-rose-700/90 text-amber-200'
                        : barrageMessage.tone === 'overclock'
                          ? 'border-amber-300 bg-amber-600/90 text-slate-950'
                          : 'border-cyan-300 bg-[#1D1642]/90 text-cyan-200'
                  }`}
                >
                  {barrageMessage.text}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Player Floating Texts */}
          <div className="pointer-events-none fixed top-16 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-1">
            <AnimatePresence>
              {playerFloaters.map((ft) => (
                <motion.div
                  key={ft.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: -8 }}
                  exit={{ opacity: 0, y: -22 }}
                  className={`px-3 py-0.5 rounded-full text-xs font-extrabold border shadow ${
                    ft.tone === 'shield'
                      ? 'bg-cyan-500/25 border-cyan-300/70 text-cyan-100'
                      : ft.tone === 'heal'
                        ? 'bg-emerald-500/25 border-emerald-300/70 text-emerald-100'
                        : ft.tone === 'overclock'
                          ? 'bg-amber-500/30 border-amber-300/80 text-amber-100'
                          : ft.tone === 'debt'
                            ? 'bg-fuchsia-600/30 border-fuchsia-400/70 text-fuchsia-100'
                            : ft.tone === 'mana'
                              ? 'bg-amber-500/25 border-amber-300/70 text-amber-100'
                              : 'bg-rose-500/30 border-rose-400/70 text-rose-100'
                  }`}
                >
                  {ft.text}
                </motion.div>
              ))}
            </AnimatePresence>
          </div>

          <TopBar />

          <main className="relative z-10 flex-1 min-h-0 flex flex-col justify-evenly py-1">
            <BossArena highlightDrop={draggingCat !== null} />
            <Cauldron highlightSlots={draggingCat === 'material'} />
          </main>

          <HandArea onDragStateChange={setDraggingCat} />

          <RestModal />
          <ResultModal />
        </div>
      )}

      <GrimoireModal />
      <PilePreviewModal />
    </>
  );
}

export default App;
