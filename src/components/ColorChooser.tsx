import { CardColor } from '../types';
import { motion, AnimatePresence } from 'motion/react';
import { Sparkles } from 'lucide-react';

interface ColorChooserProps {
  onSelect: (color: CardColor) => void;
  isOpen: boolean;
}

export default function ColorChooser({ onSelect, isOpen }: ColorChooserProps) {
  if (!isOpen) return null;

  const choices: { color: CardColor; label: string; bg: string; hoverBg: string; text: string }[] = [
    { color: 'red', label: 'Red', bg: 'bg-red-500', hoverBg: 'hover:bg-red-600', text: 'text-red-100' },
    { color: 'yellow', label: 'Yellow', bg: 'bg-amber-400', hoverBg: 'hover:bg-amber-500', text: 'text-slate-900' },
    { color: 'green', label: 'Green', bg: 'bg-green-500', hoverBg: 'hover:bg-green-600', text: 'text-green-100' },
    { color: 'blue', label: 'Blue', bg: 'bg-blue-500', hoverBg: 'hover:bg-blue-600', text: 'text-blue-100' },
  ];

  return (
    <AnimatePresence>
      <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-md z-50 flex items-center justify-center p-4">
        <motion.div
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.9, opacity: 0 }}
          className="bg-slate-900 border border-slate-800 rounded-3xl p-6 md:p-8 max-w-sm w-full text-center shadow-2xl relative overflow-hidden"
        >
          {/* Accent Glow background */}
          <div className="absolute -top-12 -left-12 w-32 h-32 bg-purple-500/20 rounded-full blur-2xl pointer-events-none" />
          <div className="absolute -bottom-12 -right-12 w-32 h-32 bg-blue-500/20 rounded-full blur-2xl pointer-events-none" />

          <div className="flex justify-center mb-4 text-purple-400 animate-pulse">
            <Sparkles size={36} />
          </div>

          <h2 className="text-2xl font-extrabold font-display tracking-tight text-white mb-2">
            Choose a Color
          </h2>
          <p className="text-slate-400 text-sm mb-6">
            You just played a Wild card! Select the next active color for the discard pile.
          </p>

          <div className="grid grid-cols-2 gap-4">
            {choices.map((choice) => (
              <motion.button
                key={choice.color}
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => onSelect(choice.color)}
                className={`flex flex-col items-center justify-center py-6 rounded-2xl ${choice.bg} ${choice.hoverBg} ${choice.text} font-bold font-display text-lg shadow-lg cursor-pointer transition-colors duration-150 border-2 border-white/10`}
              >
                <div className="w-5 h-5 rounded-full bg-white/25 mb-1" />
                {choice.label}
              </motion.button>
            ))}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
