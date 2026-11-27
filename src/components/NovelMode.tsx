import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ChevronRight, ChevronLeft, Settings, BookOpen } from 'lucide-react';
import { PlotPoint, Character } from '../types';

interface NovelModeProps {
  plotPoints: PlotPoint[];
  characters: Character[];
}

export const NovelMode: React.FC<NovelModeProps> = ({ plotPoints, characters }) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [showCharacters, setShowCharacters] = useState(false);

  const currentPoint = plotPoints[currentIndex];

  const nextPoint = () => {
    if (currentIndex < plotPoints.length - 1) {
      setCurrentIndex(currentIndex + 1);
    }
  };

  const prevPoint = () => {
    if (currentIndex > 0) {
      setCurrentIndex(currentIndex - 1);
    }
  };

  return (
    <div className="relative h-screen w-full bg-black overflow-hidden flex flex-col items-center justify-center font-sans text-white">
      {/* Background Image (Placeholder) */}
      <div 
        className="absolute inset-0 bg-cover bg-center opacity-40 transition-all duration-1000"
        style={{ backgroundImage: `url('https://picsum.photos/seed/school-days/1920/1080')` }}
      />

      {/* Character Display (Placeholder) */}
      <div className="relative z-10 flex-1 w-full flex items-end justify-center pb-32">
        <AnimatePresence mode="wait">
          <motion.div
            key={currentIndex}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="w-full max-w-4xl px-8"
          >
            {/* Novel Text Box */}
            <div className="bg-black/70 border border-white/20 rounded-2xl p-8 backdrop-blur-md shadow-2xl">
              <div className="text-emerald-400 font-mono text-sm mb-2 uppercase tracking-widest">
                Chapter 1: School Days
              </div>
              <div className="text-xl md:text-2xl leading-relaxed min-h-[100px]">
                {currentPoint?.text}
              </div>
              <div className="mt-6 flex justify-between items-center text-xs text-white/50 font-mono">
                <span>PROGRESS: {currentIndex + 1} / {plotPoints.length}</span>
                <div className="flex gap-4">
                  <button 
                    type="button"
                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); prevPoint(); }}
                    disabled={currentIndex === 0}
                    className="hover:text-white disabled:opacity-20 transition-colors"
                  >
                    <ChevronLeft size={20} />
                  </button>
                  <button 
                    type="button"
                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); nextPoint(); }}
                    disabled={currentIndex === plotPoints.length - 1}
                    className="hover:text-white disabled:opacity-20 transition-colors"
                  >
                    <ChevronRight size={20} />
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Control Bar */}
      <div className="absolute top-8 right-8 z-20 flex gap-4">
        <button 
          type="button"
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); setShowCharacters(!showCharacters); }}
          className="p-3 bg-white/10 hover:bg-white/20 rounded-full backdrop-blur-md transition-all border border-white/10"
          title="Characters"
        >
          <BookOpen size={20} />
        </button>
      </div>

      {/* Character Overlay */}
      <AnimatePresence>
        {showCharacters && (
          <motion.div
            initial={{ opacity: 0, x: 300 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 300 }}
            className="absolute top-0 right-0 h-full w-full md:w-96 bg-zinc-900/95 z-30 border-l border-white/10 p-8 overflow-y-auto backdrop-blur-xl"
          >
            <div className="flex justify-between items-center mb-8">
              <h2 className="text-2xl font-serif italic">Conquerable Characters</h2>
              <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setShowCharacters(false); }} className="text-white/50 hover:text-white">
                Close
              </button>
            </div>
            <div className="grid gap-6">
              {characters.map((char) => (
                <div key={char.id} className="group flex gap-4 p-4 bg-white/5 rounded-xl border border-white/5 hover:border-emerald-500/50 transition-all">
                  <img 
                    src={char.image} 
                    alt={char.name} 
                    className="w-16 h-24 object-cover rounded-lg shadow-lg"
                    referrerPolicy="no-referrer"
                  />
                  <div>
                    <h3 className="text-emerald-400 font-medium">{char.name}</h3>
                    <p className="text-xs text-white/60 mt-1 leading-tight">{char.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Click to Advance Overlay */}
      <div 
        className="absolute inset-0 z-0 cursor-pointer" 
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); nextPoint(); }}
      />
    </div>
  );
};
