import React from 'react';
import { X } from 'lucide-react';
import { CardIcon } from '../assets/CyberSvgs';
import { CARDS } from '../data/cards';
import { useGameStore } from '../store/useGameStore';

export const PilePreviewModal: React.FC = () => {
  const pilePreview = useGameStore((s) => s.pilePreview);
  const drawPile = useGameStore((s) => s.drawPile);
  const discardPile = useGameStore((s) => s.discardPile);
  const setPilePreview = useGameStore((s) => s.setPilePreview);

  if (!pilePreview) return null;

  const cards = pilePreview === 'draw' ? drawPile : discardPile;
  const title = pilePreview === 'draw' ? `抽牌堆 (${cards.length})` : `弃牌堆 (${cards.length})`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl max-h-[80vh] flex flex-col rounded-3xl border border-purple-400/45 bg-[#15112B]/95 overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
          <h3 className="text-base font-extrabold text-white">{title}</h3>
          <button
            type="button"
            onClick={() => setPilePreview(null)}
            className="rounded-lg p-1.5 bg-white/5 hover:bg-rose-500/20 text-slate-300"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto modal-scroll p-4">
          {cards.length === 0 ? (
            <div className="text-center py-10 text-sm text-slate-400">当前牌堆为空</div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {cards.map((inst) => {
                const def = CARDS[inst.defId];
                if (!def) return null;
                return (
                  <div
                    key={inst.uid}
                    className="rounded-xl border border-white/15 bg-[#1D1838]/90 p-2.5 flex items-start gap-2"
                  >
                    <div className="w-7 h-7 rounded-lg bg-purple-500/20 flex items-center justify-center text-cyan-200 shrink-0">
                      <CardIcon iconKey={def.iconKey} className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate flex items-center gap-1">
                        <span className="truncate">{def.name}</span>
                        {inst.isOverclocked && (
                          <span className="shrink-0 rounded bg-amber-400 text-slate-950 px-1 text-[9px] font-black">
                            ⚡x2
                          </span>
                        )}
                        {inst.devourBonus > 0 && (
                          <span className="shrink-0 rounded bg-purple-500/40 text-purple-200 px-1 text-[9px] font-bold">
                            +{inst.devourBonus}
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-400 line-clamp-2 mt-0.5">
                        {def.description}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
