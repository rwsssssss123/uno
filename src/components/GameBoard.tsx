import React, { useState, useEffect, useRef } from 'react';
import { ClientGameState, Card, CardColor } from '../types';
import CardWidget from './CardWidget';
import ColorChooser from './ColorChooser';
import { motion, AnimatePresence } from 'motion/react';
import {
  HelpCircle,
  Volume2,
  VolumeX,
  RotateCcw,
  LogOut,
  ChevronRight,
  ChevronLeft,
  AlertTriangle,
  Flame,
  MessageSquare,
  Sparkles,
  Copy,
  Check,
  Send,
} from 'lucide-react';

interface GameBoardProps {
  state: ClientGameState;
  selfId: string;
  onPlayCard: (cardId: string, chosenColor?: CardColor) => void;
  onDrawCard: () => void;
  onPass: () => void;
  onCallUno: () => void;
  onCatchUno: (targetPlayerId: string) => void;
  onLeave: () => void;
  onSendMessage: (text: string) => void;
}

// Client-side synthesized Web Audio engine
const playSound = (type: 'play' | 'draw' | 'chat' | 'victory') => {
  if (typeof window === 'undefined') return;
  try {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === 'play') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(350, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(700, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.12);
      osc.start();
      osc.stop(ctx.currentTime + 0.12);
    } else if (type === 'draw') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(400, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(200, ctx.currentTime + 0.15);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.15);
      osc.start();
      osc.stop(ctx.currentTime + 0.15);
    } else if (type === 'chat') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(550, ctx.currentTime);
      osc.frequency.setValueAtTime(750, ctx.currentTime + 0.06);
      gain.gain.setValueAtTime(0.06, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.12);
      osc.start();
      osc.stop(ctx.currentTime + 0.12);
    } else if (type === 'victory') {
      const playTone = (freq: number, start: number, duration: number) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(freq, ctx.currentTime + start);
        o.connect(g);
        g.connect(ctx.destination);
        g.gain.setValueAtTime(0.1, ctx.currentTime + start);
        g.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + start + duration);
        o.start(ctx.currentTime + start);
        o.stop(ctx.currentTime + start + duration);
      };
      playTone(523.25, 0, 0.12); // C5
      playTone(659.25, 0.12, 0.12); // E5
      playTone(783.99, 0.24, 0.12); // G5
      playTone(1046.50, 0.36, 0.3); // C6
    }
  } catch (e) {
    // Fail silently if audio context is blocked
  }
};

// Pure Framer Motion Confetti Particle Generator
function ConfettiRain() {
  const pieces = Array.from({ length: 80 }).map((_, i) => {
    const angle = Math.random() * 360;
    const size = Math.random() * 10 + 6;
    const color = [
      '#ef4444', // Red
      '#f59e0b', // Yellow
      '#10b981', // Green
      '#3b82f6', // Blue
      '#a855f7', // Purple
      '#ec4899'  // Pink
    ][Math.floor(Math.random() * 6)];
    const delay = Math.random() * 3;
    const duration = Math.random() * 3 + 2;
    const left = Math.random() * 100;
    return { id: i, angle, size, color, delay, duration, left };
  });

  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden z-40">
      {pieces.map((p) => (
        <motion.div
          key={p.id}
          initial={{ y: -50, x: `${p.left}%`, rotate: 0, opacity: 1 }}
          animate={{
            y: '105vh',
            rotate: p.angle + 360,
            opacity: [1, 1, 0.8, 0],
          }}
          transition={{
            duration: p.duration,
            delay: p.delay,
            repeat: Infinity,
            ease: 'linear',
          }}
          style={{
            position: 'absolute',
            width: p.size,
            height: p.size * 1.5,
            backgroundColor: p.color,
            borderRadius: '2px',
          }}
        />
      ))}
    </div>
  );
}

export default function GameBoard({
  state,
  selfId,
  onPlayCard,
  onDrawCard,
  onPass,
  onCallUno,
  onCatchUno,
  onLeave,
  onSendMessage,
}: GameBoardProps) {
  const [selectedWildCardId, setSelectedWildCardId] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [copied, setCopied] = useState(false);
  const [activeSidebarTab, setActiveSidebarTab] = useState<'chat' | 'logs'>('chat');
  const [chatInput, setChatInput] = useState('');

  // Setup state tracker references to trigger sound effects on state changes exactly once
  const lastMessageCountRef = useRef(0);
  const lastTopCardIdRef = useRef<string | null>(null);
  const lastWinnerIdRef = useRef<string | null>(null);

  const {
    players,
    topDiscardCard,
    currentTurn,
    direction,
    chosenColor,
    hasDrawnThisTurn,
    unoCalled,
    unoPenaltyPending,
    winnerId,
    lastAction,
    deckCount,
  } = state;

  const [secondsLeft, setSecondsLeft] = useState(60);

  useEffect(() => {
    if (winnerId || state.status !== 'playing') return;
    const interval = setInterval(() => {
      const start = state.turnStartedAt || Date.now();
      const elapsed = Date.now() - start;
      const left = Math.max(0, Math.ceil((60000 - elapsed) / 1000));
      setSecondsLeft(left);
    }, 200);

    return () => clearInterval(interval);
  }, [state.turnStartedAt, winnerId, state.status]);

  useEffect(() => {
    if (!soundEnabled) return;

    // Victory Fanfare
    if (winnerId && winnerId !== lastWinnerIdRef.current) {
      playSound('victory');
      lastWinnerIdRef.current = winnerId;
    }

    // Play Card sound
    if (topDiscardCard && topDiscardCard.id !== lastTopCardIdRef.current) {
      playSound('play');
      lastTopCardIdRef.current = topDiscardCard.id;
    }

    // Chat sound
    const currentMessages = state.messages || [];
    if (currentMessages.length > lastMessageCountRef.current) {
      playSound('chat');
      lastMessageCountRef.current = currentMessages.length;
    }
  }, [state.messages, topDiscardCard, winnerId, soundEnabled]);

  const handleCopyCode = () => {
    navigator.clipboard.writeText(state.roomId);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSendMessageSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    onSendMessage(chatInput.trim());
    setChatInput('');
  };

  const handleSendEmoji = (emoji: string) => {
    onSendMessage(emoji);
  };

  // Reorder players array so self is always index 0 (bottom seat)
  const selfIndex = players.findIndex((p) => p.id === selfId);
  const activePlayer = players[currentTurn];
  const isMyTurn = activePlayer?.id === selfId;

  const orderedPlayers =
    selfIndex !== -1 ? [...players.slice(selfIndex), ...players.slice(0, selfIndex)] : players;

  // Seat layout assignments
  const getSeatPosition = (index: number) => {
    switch (index) {
      case 0: // Bottom (Self)
        return 'col-start-2 row-start-3 self-end justify-self-center z-20';
      case 1: // Left
        return 'col-start-1 row-start-2 self-center justify-self-start -ml-4 sm:ml-0';
      case 2: // Top Left
        return 'col-start-1 row-start-1 self-start justify-self-center mt-2 sm:mt-4 ml-2 sm:ml-8';
      case 3: // Top Right
        return 'col-start-3 row-start-1 self-start justify-self-center mt-2 sm:mt-4 mr-2 sm:mr-8';
      case 4: // Right
        return 'col-start-3 row-start-2 self-center justify-self-end -mr-4 sm:mr-0';
      default:
        return '';
    }
  };

  const handleCardClick = (card: Card) => {
    if (card.color === 'wild') {
      setSelectedWildCardId(card.id);
    } else {
      onPlayCard(card.id);
    }
  };

  const handleColorSelected = (color: CardColor) => {
    if (selectedWildCardId) {
      onPlayCard(selectedWildCardId, color);
      setSelectedWildCardId(null);
    }
  };

  const isPlayable = (card: Card) => {
    if (!isMyTurn || winnerId) return false;
    if (topDiscardCard) {
      if (card.color === 'wild') return true;
      const activeColor = topDiscardCard.color === 'wild' ? chosenColor : topDiscardCard.color;
      return card.color === activeColor || card.value === topDiscardCard.value;
    }
    return false;
  };

  const selfPlayer = players.find((p) => p.id === selfId);
  const selfCards = selfPlayer?.cards || [];

  return (
    <div className="w-full max-w-6xl mx-auto p-2 sm:p-4 flex flex-col min-h-screen bg-uno-radial relative">
      
      {/* Top Header */}
      <header className="flex flex-col sm:flex-row justify-between items-center bg-slate-900/70 border border-slate-800 rounded-2xl px-4 sm:px-6 py-3 mb-4 gap-3 backdrop-blur-md">
        <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-start">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-gradient-to-tr from-red-500 to-amber-500 rounded-xl flex items-center justify-center font-extrabold font-display text-white text-lg shadow-md">
              U
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-extrabold font-display tracking-tight text-white leading-none">
                UNO 2D Battle
              </h1>
              <div className="flex items-center gap-1.5 mt-1">
                <span className="text-slate-400 text-xs font-mono">Room: {state.roomId}</span>
                <button
                  onClick={handleCopyCode}
                  className="p-1 bg-slate-950 hover:bg-slate-800 text-slate-400 hover:text-emerald-400 border border-slate-800 rounded-lg transition-colors cursor-pointer flex items-center gap-1 text-[10px]"
                >
                  {copied ? <Check size={10} className="text-emerald-400" /> : <Copy size={10} />}
                  <span>{copied ? 'Copied' : 'Share'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Active Wild Color */}
          {chosenColor && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 bg-slate-950 rounded-full border border-slate-800 text-xs sm:hidden text-slate-300">
              <div
                className={`w-3 h-3 rounded-full ${
                  chosenColor === 'red'
                    ? 'bg-red-500'
                    : chosenColor === 'yellow'
                    ? 'bg-amber-400'
                    : chosenColor === 'green'
                    ? 'bg-green-500'
                    : 'bg-blue-500'
                }`}
              />
              <span className="capitalize font-bold text-[10px] text-white">{chosenColor}</span>
            </div>
          )}
        </div>

        {/* Info Feed / Desktop Active Color display */}
        {chosenColor && (
          <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 bg-slate-950 rounded-full border border-slate-850 text-xs text-slate-300">
            <span className="text-[10px] uppercase font-bold text-slate-500">Active Color:</span>
            <div
              className={`w-3.5 h-3.5 rounded-full ${
                chosenColor === 'red'
                  ? 'bg-red-500'
                  : chosenColor === 'yellow'
                  ? 'bg-amber-400'
                  : chosenColor === 'green'
                  ? 'bg-green-500'
                  : 'bg-blue-500'
              }`}
            />
            <span className="capitalize font-semibold text-white">{chosenColor}</span>
          </div>
        )}

        <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
          <button
            onClick={() => setSoundEnabled(!soundEnabled)}
            className="p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 transition-colors cursor-pointer"
            title={soundEnabled ? 'Disable sound FX' : 'Enable sound FX'}
          >
            {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
          </button>
          <button
            onClick={onLeave}
            className="px-3 py-2 text-xs font-bold bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/20 rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <LogOut size={12} /> Leave
          </button>
        </div>
      </header>

      {/* Main Game Stage Layout */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-4 gap-4 items-stretch mb-4">
        
        {/* Play Table Card Area (Takes up 3 columns) */}
        <div className="lg:col-span-3 bg-slate-900/45 border border-slate-850/80 rounded-3xl p-3 sm:p-6 relative flex flex-col justify-between overflow-hidden shadow-2xl backdrop-blur-sm min-h-[460px] sm:min-h-[500px]">
          
          {/* Circular Grid Table */}
          <div className="flex-1 grid grid-cols-3 grid-rows-3 relative w-full h-full min-h-[380px] sm:min-h-[420px]">
            {orderedPlayers.map((player, idx) => {
              const originalIndex = players.findIndex((p) => p.id === player.id);
              const isActive = originalIndex === currentTurn;
              const hasUno = player.cardCount === 1 && unoCalled[player.id];
              const vulnerable = unoPenaltyPending === player.id;

              return (
                <div key={player.id} className={`${getSeatPosition(idx)} transition-all duration-300`}>
                  <motion.div
                    animate={isActive ? { scale: [1, 1.04, 1] } : {}}
                    transition={{ repeat: Infinity, duration: 2.5 }}
                    className={`flex flex-col items-center p-2 sm:p-3 rounded-2xl border transition-all duration-300 relative ${
                      isActive
                        ? 'bg-slate-950 border-emerald-500 shadow-lg ring-2 ring-emerald-500/20'
                        : 'bg-slate-950/70 border-slate-800'
                    }`}
                  >
                    {/* Active turn indicator dot */}
                    {isActive && (
                      <span className="absolute -top-1 -left-1 flex h-3 w-3">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500"></span>
                      </span>
                    )}

                    <div className="flex items-center gap-2">
                      <span className="text-2xl sm:text-3xl filter drop-shadow select-none">{player.avatar}</span>
                      <div className="text-left">
                        <p className="font-bold text-xs sm:text-sm text-slate-100 flex items-center gap-1 leading-none max-w-[80px] sm:max-w-[120px] truncate">
                          {player.name}
                        </p>
                        {player.id === selfId && (
                          <span className="text-[8px] bg-emerald-500/20 text-emerald-400 px-1 rounded uppercase font-bold mt-0.5 inline-block">
                            You
                          </span>
                        )}
                        <span className="text-[9px] text-slate-500 block mt-0.5 font-medium leading-none">
                          {player.isBot ? '🤖 CPU' : '👤 Player'}
                        </span>
                      </div>
                    </div>

                    {/* Stats */}
                    <div className="mt-1.5 w-full flex items-center justify-between border-t border-slate-850 pt-1.5 gap-2">
                      <div className="flex items-center gap-1">
                        <div className="flex -space-x-1 shrink-0 scale-90 sm:scale-100">
                          <div className="w-2.5 h-3.5 bg-red-600 rounded-sm border border-red-400 rotate-[-12deg]" />
                          <div className="w-2.5 h-3.5 bg-blue-600 rounded-sm border border-blue-400" />
                        </div>
                        <span className="text-[10px] sm:text-xs font-bold font-display text-slate-200">
                          {player.cardCount}
                        </span>
                      </div>

                      {isActive && (
                        <span className={`flex items-center gap-0.5 text-[9px] sm:text-[10px] font-black px-1.5 py-0.5 rounded-full border shadow-sm transition-colors duration-300 ${
                          secondsLeft <= 15
                            ? 'bg-rose-500/20 text-rose-400 border-rose-500/50 animate-pulse'
                            : 'bg-indigo-500/20 text-indigo-400 border-indigo-500/50'
                        }`}>
                          ⏱️ {secondsLeft}s
                        </span>
                      )}

                      {hasUno && (
                        <span className="flex items-center gap-0.5 text-[8px] sm:text-[10px] font-extrabold bg-amber-500 text-slate-950 px-1.5 py-0.5 rounded-full animate-bounce">
                          <Flame size={10} fill="currentColor" /> UNO!
                        </span>
                      )}

                      {vulnerable && (
                        <button
                          onClick={() => onCatchUno(player.id)}
                          className="flex items-center gap-0.5 text-[8px] sm:text-[10px] font-extrabold bg-red-500 hover:bg-red-600 text-white px-1.5 py-0.5 rounded-full animate-pulse cursor-pointer border border-red-400 shadow"
                        >
                          <AlertTriangle size={10} /> CATCH!
                        </button>
                      )}
                    </div>
                  </motion.div>
                </div>
              );
            })}

            {/* Circular Table Core */}
            <div className="col-start-2 row-start-2 flex items-center justify-center relative bg-slate-950/25 rounded-full p-2 sm:p-4 border border-slate-850/20">
              
              {/* Spinning turn helper indicators */}
              <motion.div
                animate={{ rotate: direction === 'clockwise' ? 360 : -360 }}
                transition={{ repeat: Infinity, duration: 20, ease: 'linear' }}
                className="absolute inset-0 border border-dashed border-slate-700/30 rounded-full flex items-center justify-center pointer-events-none"
              >
                <div className="absolute top-1 rotate-90 text-slate-600/50">
                  {direction === 'clockwise' ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
                </div>
                <div className="absolute bottom-1 -rotate-90 text-slate-600/50">
                  {direction === 'clockwise' ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
                </div>
              </motion.div>

              {/* Deck and Discard */}
              <div className="flex items-center justify-center gap-3 sm:gap-6 z-10">
                {/* Draw Pile */}
                <div className="flex flex-col items-center">
                  <motion.div
                    whileHover={isMyTurn && !hasDrawnThisTurn && !winnerId ? { scale: 1.05 } : {}}
                    whileTap={isMyTurn && !hasDrawnThisTurn && !winnerId ? { scale: 0.95 } : {}}
                    onClick={isMyTurn && !hasDrawnThisTurn && !winnerId ? onDrawCard : undefined}
                    className={`relative select-none w-12 sm:w-16 h-18 sm:h-24 rounded-lg flex flex-col items-center justify-center text-white font-extrabold font-display shadow-lg border-2 ${
                      isMyTurn && !hasDrawnThisTurn && !winnerId
                        ? 'bg-gradient-to-br from-purple-700 to-indigo-900 border-indigo-400 cursor-pointer card-glow-wild animate-pulse'
                        : 'bg-gradient-to-br from-slate-800 to-slate-900 border-slate-700 cursor-not-allowed'
                    }`}
                  >
                    <div className="absolute inset-0.5 border border-white/5 rounded" />
                    <span className="text-white bg-slate-950/40 px-1 py-0.5 rounded text-[8px] sm:text-[10px] tracking-widest leading-none">
                      UNO
                    </span>
                  </motion.div>
                  <span className="text-[9px] text-slate-500 font-mono mt-1 sm:mt-1.5">
                    Draw ({deckCount})
                  </span>
                </div>

                {/* Discard Pile */}
                <div className="flex flex-col items-center">
                  {topDiscardCard ? (
                    <div className="relative">
                      <div className="absolute w-12 sm:w-16 h-18 sm:h-24 bg-slate-950 border border-slate-800 rounded-lg translate-x-1 translate-y-1 rotate-6 shadow" />
                      <CardWidget card={topDiscardCard} size="sm" rotation={-4} />
                    </div>
                  ) : (
                    <div className="w-12 sm:w-16 h-18 sm:h-24 rounded-lg bg-slate-950 border border-slate-800 border-dashed flex items-center justify-center text-slate-600 text-[10px]">
                      Empty
                    </div>
                  )}
                  <span className="text-[9px] text-slate-500 font-mono mt-1 sm:mt-1.5">Discard</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Sidebar Log / Chat Panel (1 column) */}
        <div className="bg-slate-900/60 border border-slate-850 rounded-3xl p-4 sm:p-5 flex flex-col justify-between shadow-lg backdrop-blur-sm min-h-[360px]">
          
          {/* Header tabs switcher */}
          <div className="flex flex-col h-full">
            <div className="flex border-b border-slate-800 mb-3 bg-slate-950/50 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setActiveSidebarTab('chat')}
                className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  activeSidebarTab === 'chat'
                    ? 'bg-indigo-600 text-white shadow-md'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <MessageSquare size={13} /> Chat 💬
              </button>
              <button
                type="button"
                onClick={() => setActiveSidebarTab('logs')}
                className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  activeSidebarTab === 'logs'
                    ? 'bg-indigo-600 text-white shadow-md'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <RotateCcw size={13} /> Logs
              </button>
            </div>

            {/* TAB 1: Real-time Live Chat Feed with Friends & Bots */}
            {activeSidebarTab === 'chat' && (
              <div className="flex-1 flex flex-col justify-between min-h-[280px]">
                {/* Scrollable messages container */}
                <div className="flex-1 max-h-[220px] overflow-y-auto space-y-1.5 pr-1 scrollbar-thin flex flex-col-reverse">
                  <div className="space-y-1.5 mt-auto">
                    {(state.messages || []).length === 0 ? (
                      <p className="text-slate-500 text-[11px] italic text-center py-6">
                        No messages yet. Send a card emoji or type hello!
                      </p>
                    ) : (
                      state.messages?.map((msg) => (
                        <div key={msg.id} className="bg-slate-950/40 border border-slate-850 p-2 rounded-xl text-left">
                          <div className="flex justify-between items-baseline mb-0.5">
                            <span className="font-extrabold text-[10px] text-indigo-400 truncate max-w-[120px]">
                              {msg.senderName}
                            </span>
                            <span className="text-[8px] text-slate-600">
                              {new Date(msg.timestamp).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-200 font-medium break-words leading-tight">
                            {msg.text}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Quick Touch Emoji Selector Grid (Extremely fast for mobile!) */}
                <div className="border-t border-slate-800/60 pt-2 mt-2">
                  <div className="grid grid-cols-8 gap-1 mb-2">
                    {['🔥', '😂', '😢', '😠', '😮', '👑', '🃏', '👏'].map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => handleSendEmoji(emoji)}
                        className="p-1 text-xs bg-slate-950 hover:bg-slate-800 border border-slate-850 rounded-lg hover:scale-110 active:scale-90 transition-transform duration-100 cursor-pointer text-center"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>

                  {/* Input Form */}
                  <form onSubmit={handleSendMessageSubmit} className="flex gap-1.5">
                    <input
                      type="text"
                      placeholder="Type a message..."
                      maxLength={55}
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      className="flex-1 bg-slate-950 border border-slate-850 rounded-xl px-2.5 py-1.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500 min-w-0"
                    />
                    <button
                      type="submit"
                      className="p-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl transition-colors cursor-pointer flex items-center justify-center shrink-0"
                    >
                      <Send size={12} />
                    </button>
                  </form>
                </div>
              </div>
            )}

            {/* TAB 2: Action Log Feed */}
            {activeSidebarTab === 'logs' && (
              <div className="flex-1 flex flex-col justify-between min-h-[280px]">
                <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
                  {lastAction ? (
                    <div className="bg-slate-950/60 border border-slate-850 p-2.5 rounded-xl">
                      <span className="text-[9px] text-slate-500 block mb-1 font-mono">
                        {new Date(lastAction.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </span>
                      <p className="text-[11px] text-slate-300 font-medium leading-normal">
                        {lastAction.text}
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500 italic text-center py-4">No logged actions yet.</p>
                  )}

                  <div className="bg-slate-950/20 border border-slate-850/40 p-3 rounded-xl mt-2 text-left">
                    <h4 className="text-[10px] font-bold text-slate-300 flex items-center gap-1 mb-1">
                      <HelpCircle size={12} /> Cheat Sheet:
                    </h4>
                    <ul className="text-[9px] text-slate-500 space-y-0.5 list-disc pl-3 leading-tight">
                      <li>Match color or top card card value.</li>
                      <li>Wilds can be played anytime.</li>
                      <li>On playing 1-card left, call <strong>UNO!</strong></li>
                    </ul>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* UNO button and actions */}
          <div className="border-t border-slate-800 pt-3 mt-3 flex flex-col gap-1.5">
            {selfPlayer && selfCards.length === 1 && !unoCalled[selfId] && (
              <motion.button
                animate={{ scale: [1, 1.05, 1] }}
                transition={{ repeat: Infinity, duration: 1.2 }}
                onClick={onCallUno}
                className="w-full py-2.5 bg-gradient-to-r from-red-600 via-amber-500 to-yellow-500 hover:brightness-110 text-white font-black font-display text-sm tracking-wider rounded-xl shadow-xl flex items-center justify-center gap-1 cursor-pointer border border-yellow-400 uppercase"
              >
                <Flame size={14} fill="currentColor" /> Call UNO!
              </motion.button>
            )}

            {isMyTurn && (
              <div className="bg-slate-950 border border-emerald-500/30 rounded-xl p-2 text-center overflow-hidden relative">
                <div className="flex justify-between items-center mb-1 relative z-10 px-1">
                  <span className="text-[10px] font-bold text-emerald-400">⚡ Your Turn</span>
                  <span className={`text-[10px] font-black font-mono ${secondsLeft <= 15 ? 'text-rose-400 animate-pulse' : 'text-slate-400'}`}>
                    {secondsLeft}s
                  </span>
                </div>
                {/* Visual animated progress bar */}
                <div className="w-full h-1 bg-slate-900 rounded-full mb-1.5 overflow-hidden">
                  <div 
                    className={`h-full transition-all duration-300 ${secondsLeft <= 15 ? 'bg-rose-500' : 'bg-emerald-500'}`}
                    style={{ width: `${(secondsLeft / 60) * 100}%` }}
                  />
                </div>
                {hasDrawnThisTurn ? (
                  <motion.button
                    whileTap={{ scale: 0.95 }}
                    onClick={onPass}
                    className="w-full py-1.5 bg-slate-800 hover:bg-slate-700 text-white text-[10px] font-bold rounded-lg border border-slate-700 cursor-pointer relative z-10"
                  >
                    Keep & Pass Turn
                  </motion.button>
                ) : (
                  <p className="text-[9px] text-slate-500 leading-none relative z-10">Play matching card or Draw.</p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Human Player Hand Area */}
      <footer className="bg-slate-900/60 border border-slate-850 rounded-3xl p-3 sm:p-5 shadow-2xl backdrop-blur-md relative overflow-hidden">
        <div className="absolute -top-12 -right-12 w-32 h-32 bg-indigo-500/10 rounded-full blur-2xl pointer-events-none" />

        <div className="flex justify-between items-center mb-2 border-b border-slate-850 pb-2 gap-2">
          <div>
            <h3 className="text-xs sm:text-sm font-extrabold font-display text-white tracking-wide flex items-center gap-1.5">
              Your Cards Hand{' '}
              <span className="text-[10px] bg-slate-950 px-2 py-0.5 rounded-full border border-slate-850 text-slate-400 font-mono">
                {selfCards.length} Cards
              </span>
            </h3>
          </div>

          {isMyTurn && (
            <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 px-2.5 py-1 rounded-xl text-[10px] font-bold flex items-center gap-1 animate-pulse">
              <Sparkles size={11} /> Active Turn
            </div>
          )}
        </div>

        {/* Dynamic Curved overlapping Card Fan */}
        <div className="flex items-center justify-center py-3 overflow-x-auto max-w-full">
          {selfCards.length === 0 ? (
            <p className="text-slate-500 text-xs italic py-4">No cards remaining!</p>
          ) : (
            <div className="flex justify-center -space-x-8 sm:-space-x-12 px-6 py-4 select-none min-h-[150px] items-end">
              {selfCards.map((card, idx) => {
                const playable = isPlayable(card);
                const totalCards = selfCards.length;
                const rotationAngle = totalCards > 1 
                  ? (idx - (totalCards - 1) / 2) * Math.min(5, 32 / Math.max(1, totalCards))
                  : 0;
                const verticalOffset = totalCards > 1
                  ? Math.abs(idx - (totalCards - 1) / 2) * Math.min(2.5, 14 / Math.max(1, totalCards))
                  : 0;

                return (
                  <motion.div
                    key={card.id}
                    style={{
                      rotate: `${rotationAngle}deg`,
                      y: verticalOffset,
                      transformOrigin: 'bottom center',
                    }}
                    whileHover={{
                      y: -24,
                      scale: 1.15,
                      rotate: 0,
                      zIndex: 100,
                    }}
                    transition={{ type: 'spring', stiffness: 260, damping: 20 }}
                    className="relative cursor-pointer shrink-0 first:ml-0"
                  >
                    {playable && (
                      <span className="absolute -inset-1 rounded-xl bg-emerald-500/25 blur-md animate-pulse z-0 pointer-events-none" />
                    )}
                    <CardWidget
                      card={card}
                      playable={playable}
                      onClick={() => handleCardClick(card)}
                    />
                  </motion.div>
                );
              })}
            </div>
          )}
        </div>
      </footer>

      {/* Wild Color picker selection */}
      <ColorChooser isOpen={selectedWildCardId !== null} onSelect={handleColorSelected} />

      {/* Confetti + Victory Overlay Modal */}
      <AnimatePresence>
        {winnerId && (
          <div className="fixed inset-0 bg-slate-950/90 backdrop-blur-md z-50 flex flex-col items-center justify-center p-4">
            <ConfettiRain />
            
            <motion.div
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.8, opacity: 0 }}
              className="bg-slate-900 border border-slate-800 p-8 rounded-3xl max-w-sm w-full text-center shadow-2xl relative z-50"
            >
              <motion.div 
                animate={{ rotate: 360 }}
                transition={{ duration: 10, repeat: Infinity, ease: 'linear' }}
                className="text-6xl mb-4 text-center inline-block"
              >
                🏆
              </motion.div>
              <h2 className="text-3xl font-black font-display text-white tracking-tight">
                Victory!
              </h2>
              <p className="text-slate-400 mt-2 mb-6 text-sm">
                The battle is won!{' '}
                <strong className="text-emerald-400 font-black text-lg block mt-1">
                  {players.find((p) => p.id === winnerId)?.name || 'Someone'} is the champion!
                </strong>
              </p>

              <button
                onClick={onLeave}
                className="w-full py-4 bg-gradient-to-r from-red-500 via-amber-500 to-emerald-500 text-white font-extrabold font-display rounded-2xl text-base hover:brightness-110 flex items-center justify-center gap-2 cursor-pointer shadow-xl border border-white/10"
              >
                Back to Lobby
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
