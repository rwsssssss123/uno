import { Card } from '../types';
import { motion } from 'motion/react';
import { Ban, ArrowLeftRight, Paintbrush } from 'lucide-react';

interface CardWidgetProps {
  card: Card;
  onClick?: () => void;
  playable?: boolean;
  size?: 'sm' | 'md' | 'lg';
  rotation?: number; // visual tilt for discard pile cards
}

export default function CardWidget({
  card,
  onClick,
  playable = false,
  size = 'md',
  rotation = 0,
}: CardWidgetProps) {
  const isWild = card.color === 'wild';

  // Sizing definitions
  const sizeClasses = {
    sm: 'w-14 h-22 text-xs rounded-md border-2',
    md: 'w-24 h-36 rounded-xl border-3',
    lg: 'w-32 h-48 rounded-2xl border-4',
  };

  // Color mapping
  const bgStyles = {
    red: 'bg-gradient-to-br from-red-500 to-red-700 border-red-400',
    yellow: 'bg-gradient-to-br from-amber-400 to-yellow-600 border-yellow-300 text-slate-900',
    green: 'bg-gradient-to-br from-emerald-500 to-green-700 border-green-400',
    blue: 'bg-gradient-to-br from-blue-500 to-blue-700 border-blue-400',
    wild: 'bg-gradient-to-br from-slate-800 to-slate-950 border-purple-500',
  };

  const getGlowClass = () => {
    if (!playable) return '';
    if (card.color === 'red') return 'card-glow-red border-red-200 cursor-pointer';
    if (card.color === 'yellow') return 'card-glow-yellow border-yellow-100 cursor-pointer';
    if (card.color === 'green') return 'card-glow-green border-green-200 cursor-pointer';
    if (card.color === 'blue') return 'card-glow-blue border-blue-200 cursor-pointer';
    return 'card-glow-wild border-purple-300 cursor-pointer';
  };

  // Render the center symbol
  const renderCenterValue = () => {
    const iconSize = size === 'sm' ? 16 : size === 'md' ? 32 : 44;

    switch (card.value) {
      case 'skip':
        return <Ban size={iconSize} className="drop-shadow-md" />;
      case 'reverse':
        return <ArrowLeftRight size={iconSize} className="drop-shadow-md" />;
      case 'draw2':
        return <span className="font-extrabold tracking-tighter drop-shadow-md text-2xl md:text-3xl lg:text-4xl">+2</span>;
      case 'draw4':
        return <span className="font-extrabold tracking-tighter drop-shadow-md text-2xl md:text-3xl lg:text-4xl">+4</span>;
      case 'wild':
        return <Paintbrush size={iconSize} className="drop-shadow-md text-purple-400" />;
      default:
        return <span className="font-extrabold font-display drop-shadow-md text-3xl md:text-5xl lg:text-6xl">{card.value}</span>;
    }
  };

  const renderCornerValue = () => {
    switch (card.value) {
      case 'skip':
        return <Ban size={12} />;
      case 'reverse':
        return <ArrowLeftRight size={12} />;
      case 'draw2':
        return '+2';
      case 'draw4':
        return '+4';
      case 'wild':
        return 'W';
      default:
        return card.value;
    }
  };

  return (
    <motion.div
      onClick={playable && onClick ? onClick : undefined}
      style={{ rotate: rotation }}
      whileHover={playable ? { scale: 1.08, y: -8, zIndex: 10 } : {}}
      className={`relative select-none flex flex-col justify-between p-2 shadow-xl border font-display transition-all duration-200 ${
        sizeClasses[size]
      } ${bgStyles[card.color]} ${getGlowClass()}`}
    >
      {/* Top Left Corner */}
      <div className="flex flex-col items-center leading-none font-bold text-sm select-none">
        <span>{renderCornerValue()}</span>
        {!isWild && (
          <div className={`w-2 h-2 rounded-full mt-0.5 ${
            card.color === 'red' ? 'bg-red-300' :
            card.color === 'yellow' ? 'bg-yellow-100' :
            card.color === 'green' ? 'bg-green-300' : 'bg-blue-300'
          }`} />
        )}
      </div>

      {/* Center tilted white/shaded ellipse */}
      <div className="absolute inset-2 select-none pointer-events-none rounded-full bg-black/10 flex items-center justify-center overflow-hidden rotate-12">
        {/* Wild card segment colors in background */}
        {isWild && (
          <div className="absolute inset-0 grid grid-cols-2 grid-rows-2 -rotate-12">
            <div className="bg-red-600/30" />
            <div className="bg-blue-600/30" />
            <div className="bg-yellow-500/30" />
            <div className="bg-green-600/30" />
          </div>
        )}
      </div>

      {/* Actual Center Symbol */}
      <div className="flex items-center justify-center self-center z-5 text-white drop-shadow select-none">
        <div className={`flex items-center justify-center ${card.color === 'yellow' ? 'text-slate-950' : 'text-white'}`}>
          {renderCenterValue()}
        </div>
      </div>

      {/* Bottom Right Corner */}
      <div className="flex flex-col items-center leading-none font-bold text-sm rotate-180 select-none">
        <span>{renderCornerValue()}</span>
        {!isWild && (
          <div className={`w-2 h-2 rounded-full mt-0.5 ${
            card.color === 'red' ? 'bg-red-300' :
            card.color === 'yellow' ? 'bg-yellow-100' :
            card.color === 'green' ? 'bg-green-300' : 'bg-blue-300'
          }`} />
        )}
      </div>
    </motion.div>
  );
}
