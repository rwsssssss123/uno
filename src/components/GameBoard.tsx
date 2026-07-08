import { useState } from 'react';
import { ClientGameState, Card, CardColor } from '../types';
import CardWidget from './CardWidget';
import ColorChooser from './ColorChooser';
import { motion, AnimatePresence } from 'motion/react';
import {
  HelpCircle,
  Volume2,
  VolumeX,
  Volume1,
  RotateCcw,
  LogOut,
  ChevronRight,
  ChevronLeft,
  AlertTriangle,
  Flame,
  MessageSquare,
  Sparkles,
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
}: GameBoardProps) {
  const [selectedWildCardId, setSelectedWildCardId] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);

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

  // Find index of self player
  const selfIndex = players.findIndex((p) => p.id === selfId);
  const activePlayer = players[currentTurn];
  const isMyTurn = activePlayer?.id === selfId;

  // Reorder players array so self is always index 0 (renders at bottom)
  const orderedPlayers =
    selfIndex !== -1 ? [...players.slice(selfIndex), ...players.slice(0, selfIndex)] : players;

  // Map ordered positions to board seats
  // orderedPlayers[0]: Bottom (Self)
  // orderedPlayers[1]: Left
  // orderedPlayers[2]: Top Left
  // orderedPlayers[3]: Top Right
  // orderedPlayers[4]: Right
  const getSeatPosition = (index: number) => {
    switch (index) {
      case 0: // Self
        return 'col-start-2 row-start-3 self-end justify-self-center';
      case 1: // Left player
        return 'col-start-1 row-start-2 self-center justify-self-start';
      case 2: // Top Left player
        return 'col-start-1 row-start-1 self-start justify-self-center mt-4 ml-8';
      case 3: // Top Right player
        return 'col-start-3 row-start-1 self-start justify-self-center mt-4 mr-8';
      case 4: // Right player
        return 'col-start-3 row-start-2 self-center justify-self-end';
      default:
        return '';
    }
  };

  const handleCardClick = (card: Card) => {
    if (card.color === 'wild') {
      setSelectedWildCardId(card.id); // Open color chooser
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

  // Helper to check if a card is currently playable by the user
  const isPlayable = (card: Card) => {
    if (!isMyTurn || winnerId) return false;
    // If drawn, you can only play the drawn card (or pass), but in this simple implementation
    // standard UNO rules check if it matches the current discard pile.
    if (topDiscardCard) {
      // Check validation
      if (card.color === 'wild') return true;
      const activeColor = topDiscardCard.color === 'wild' ? chosenColor : topDiscardCard.color;
      return card.color === activeColor || card.value === topDiscardCard.value;
    }
    return false;
  };

  const selfPlayer = players.find((p) => p.id === selfId);
  const selfCards = selfPlayer?.cards || [];

  return (
    <div className="w-full max-w-6xl mx-auto p-2 md:p-4 flex flex-col min-h-screen bg-uno-radial">
      {/* Top Header / Bar */}
      <header className="flex justify-between items-center bg-slate-900/60 border border-slate-800 rounded-2xl px-6 py-3.5 mb-4 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 bg-gradient-to-tr from-red-500 to-amber-500 rounded-xl flex items-center justify-center font-extrabold font-display text-white text-lg">
            U
          </div>
          <div>
            <h1 className="text-lg font-extrabold font-display tracking-tight text-white leading-none">
              UNO 2D Battle
            </h1>
            <span className="text-slate-400 text-xs">Room Code: {state.roomId}</span>
          </div>
        </div>

        {/* Info Feed / Active color */}
        {chosenColor && (
          <div className="flex items-center gap-2 px-3 py-1.5 bg-slate-950 rounded-full border border-slate-850 text-xs text-slate-300">
            <span className="text-[10px] uppercase font-bold text-slate-500">Active Wild Color:</span>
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

        <div className="flex items-center gap-2">
          <button
            onClick={() => setSoundEnabled(!soundEnabled)}
            className="p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 transition-colors cursor-pointer"
          >
            {soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
          </button>
          <button
            onClick={onLeave}
            className="px-3 py-2 text-xs font-bold bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/20 rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <LogOut size={14} /> Leave
          </button>
        </div>
      </header>

      {/* Main Game Stage Layout (Bento structure / Grid) */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-4 gap-4 items-stretch mb-4">
        {/* Play Table Card Area (Takes up 3 columns) */}
        <div className="lg:col-span-3 bg-slate-900/45 border border-slate-850/80 rounded-3xl p-6 relative flex flex-col justify-between overflow-hidden shadow-2xl backdrop-blur-sm min-h-[500px]">
          {/* Circular Grid Table for 5 Players */}
          <div className="flex-1 grid grid-cols-3 grid-rows-3 relative w-full h-full">
            {orderedPlayers.map((player, idx) => {
              const originalIndex = players.findIndex((p) => p.id === player.id);
              const isActive = originalIndex === currentTurn;
              const hasUno = player.cardCount === 1 && unoCalled[player.id];
              const vulnerable = unoPenaltyPending === player.id;

              return (
                <div key={player.id} className={`${getSeatPosition(idx)} z-10 transition-all duration-300`}>
                  <motion.div
                    animate={isActive ? { scale: [1, 1.03, 1] } : {}}
                    transition={{ repeat: Infinity, duration: 2 }}
                    className={`flex flex-col items-center p-3 rounded-2xl border transition-all duration-300 relative ${
                      isActive
                        ? 'bg-slate-950 border-emerald-500 shadow-lg ring-2 ring-emerald-500/20'
                        : 'bg-slate-950/70 border-slate-800'
                    }`}
                  >
                    {/* Active turn indicator dot */}
                    {isActive && (
                      <span className="absolute -top-1.5 -left-1.5 flex h-3.5 w-3.5">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-emerald-500"></span>
                      </span>
                    )}

                    {/* Left/Right seat fan visualization */}
                    <div className="flex items-center gap-3">
                      <span className="text-3.5xl filter drop-shadow select-none">{player.avatar}</span>
                      <div className="text-left">
                        <p className="font-bold text-sm text-slate-100 flex items-center gap-1.5 leading-none">
                          {player.name}
                          {player.id === selfId && (
                            <span className="text-[9px] bg-slate-800 text-slate-400 px-1 py-0.5 rounded uppercase font-bold">
                              You
                            </span>
                          )}
                        </p>
                        <span className="text-[10px] text-slate-500 block mt-0.5 font-medium">
                          {player.isBot ? '🤖 Bot CPU' : '👤 Human'}
                        </span>
                      </div>
                    </div>

                    {/* Card stats / Indicators */}
                    <div className="mt-2 w-full flex items-center justify-between border-t border-slate-850 pt-2 gap-4">
                      {/* Hands size indicator */}
                      <div className="flex items-center gap-1.5">
                        <div className="flex -space-x-1">
                          <div className="w-3.5 h-5 bg-red-600 rounded-sm border border-red-400 rotate-[-12deg]" />
                          <div className="w-3.5 h-5 bg-blue-600 rounded-sm border border-blue-400" />
                          <div className="w-3.5 h-5 bg-yellow-500 rounded-sm border border-yellow-300 rotate-[12deg]" />
                        </div>
                        <span className="text-xs font-bold font-display text-slate-200">
                          {player.cardCount} Cards
                        </span>
                      </div>

                      {/* UNO state flags */}
                      {hasUno && (
                        <span className="flex items-center gap-1 text-[10px] font-extrabold bg-amber-500 text-slate-950 px-2 py-0.5 rounded-full animate-bounce">
                          <Flame size={12} fill="currentColor" /> UNO!
                        </span>
                      )}

                      {/* Catch penalty warnings */}
                      {vulnerable && (
                        <button
                          onClick={() => onCatchUno(player.id)}
                          className="flex items-center gap-1 text-[10px] font-extrabold bg-red-500 hover:bg-red-600 text-white px-2 py-1 rounded-full animate-pulse cursor-pointer border border-red-400 shadow-md"
                          title="Click to catch them forgetting UNO!"
                        >
                          <AlertTriangle size={11} /> CATCH!
                        </button>
                      )}
                    </div>
                  </motion.div>
                </div>
              );
            })}

            {/* Table Core - Discard Pile + Draw Deck + Turn direction arrows */}
            <div className="col-start-2 row-start-2 flex items-center justify-center relative bg-slate-950/20 rounded-full p-4 border border-slate-850/30">
              {/* Dynamic spinning Direction indicators */}
              <motion.div
                animate={{ rotate: direction === 'clockwise' ? 360 : -360 }}
                transition={{ repeat: Infinity, duration: 15, ease: 'linear' }}
                className="absolute inset-0 border border-dashed border-slate-700/40 rounded-full flex items-center justify-center pointer-events-none"
              >
                {/* Visual arrow markings */}
                <div className="absolute top-1 rotate-90 text-slate-600/60">
                  {direction === 'clockwise' ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
                </div>
                <div className="absolute bottom-1 -rotate-90 text-slate-600/60">
                  {direction === 'clockwise' ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
                </div>
                <div className="absolute right-1 text-slate-600/60">
                  {direction === 'clockwise' ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
                </div>
                <div className="absolute left-1 text-slate-600/60">
                  {direction === 'clockwise' ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
                </div>
              </motion.div>

              {/* Deck and Discard side-by-side */}
              <div className="flex items-center justify-center gap-6 z-10">
                {/* DRAW PILE / DECK */}
                <div className="flex flex-col items-center">
                  <motion.div
                    whileHover={isMyTurn && !hasDrawnThisTurn && !winnerId ? { scale: 1.05 } : {}}
                    whileTap={isMyTurn && !hasDrawnThisTurn && !winnerId ? { scale: 0.95 } : {}}
                    onClick={isMyTurn && !hasDrawnThisTurn && !winnerId ? onDrawCard : undefined}
                    className={`relative select-none w-16 h-24 rounded-lg flex flex-col items-center justify-center text-white font-extrabold font-display shadow-lg border-2 ${
                      isMyTurn && !hasDrawnThisTurn && !winnerId
                        ? 'bg-gradient-to-br from-purple-700 to-indigo-900 border-indigo-400 cursor-pointer card-glow-wild animate-pulse'
                        : 'bg-gradient-to-br from-slate-800 to-slate-900 border-slate-700 cursor-not-allowed'
                    }`}
                  >
                    <div className="absolute inset-1 border border-white/10 rounded" />
                    <span className="text-white bg-slate-950/40 px-2 py-0.5 rounded text-[10px] tracking-widest leading-none">
                      UNO
                    </span>
                  </motion.div>
                  <span className="text-[10px] text-slate-500 font-mono mt-1.5">
                    Draw ({deckCount})
                  </span>
                </div>

                {/* DISCARD PILE */}
                <div className="flex flex-col items-center">
                  {topDiscardCard ? (
                    <div className="relative">
                      {/* Stacked shadows under discard card */}
                      <div className="absolute w-16 h-24 bg-slate-950 border border-slate-800 rounded-lg translate-x-1.5 translate-y-1.5 rotate-6 shadow" />
                      <div className="absolute w-16 h-24 bg-slate-950 border border-slate-800 rounded-lg -translate-x-1 -translate-y-1 -rotate-12 shadow" />
                      <CardWidget card={topDiscardCard} size="sm" rotation={5} />
                    </div>
                  ) : (
                    <div className="w-16 h-24 rounded-lg bg-slate-950 border border-slate-800 border-dashed flex items-center justify-center text-slate-600 text-[10px]">
                      Empty
                    </div>
                  )}
                  <span className="text-[10px] text-slate-500 font-mono mt-1.5">Discard</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Sidebar logs / history feed (1 column) */}
        <div className="bg-slate-900/60 border border-slate-850 rounded-3xl p-5 flex flex-col justify-between shadow-lg backdrop-blur-sm">
          <div>
            <h3 className="text-sm font-bold text-slate-200 uppercase tracking-widest border-b border-slate-800 pb-3 mb-4 flex items-center gap-1.5">
              <MessageSquare size={16} className="text-indigo-400" /> Action Logs
            </h3>

            {/* Action feed scrolling log */}
            <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
              {lastAction ? (
                <div className="bg-slate-950/60 border border-slate-850 p-3 rounded-2xl">
                  <span className="text-[10px] text-slate-500 block mb-1 font-mono">
                    {new Date(lastAction.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                  <p className="text-xs text-slate-300 font-medium leading-relaxed">
                    {lastAction.text}
                  </p>
                </div>
              ) : (
                <p className="text-xs text-slate-500 italic text-center py-4">No events logged yet.</p>
              )}

              {/* Instruction guide */}
              <div className="bg-slate-950/20 border border-slate-850/40 p-4 rounded-2xl mt-4">
                <h4 className="text-xs font-bold text-slate-300 flex items-center gap-1 mb-1.5">
                  <HelpCircle size={14} /> Quick Rules:
                </h4>
                <ul className="text-[10px] text-slate-500 space-y-1 list-disc pl-3">
                  <li>Match card color or value with top discard card.</li>
                  <li>Wilds can be played on any color anytime.</li>
                  <li>If you play down to 1 card, click <strong>UNO</strong> immediately!</li>
                  <li>If another player is on 1 card and forgot UNO, click <strong>CATCH</strong> to penalize them!</li>
                </ul>
              </div>
            </div>
          </div>

          {/* UNO Button for User */}
          <div className="border-t border-slate-800 pt-4 mt-4 flex flex-col gap-2">
            {selfPlayer && selfCards.length === 1 && !unoCalled[selfId] && (
              <motion.button
                animate={{ scale: [1, 1.05, 1] }}
                transition={{ repeat: Infinity, duration: 1.5 }}
                onClick={onCallUno}
                className="w-full py-4 bg-gradient-to-r from-red-600 via-amber-500 to-yellow-500 hover:brightness-110 text-white font-black font-display text-xl tracking-wider rounded-2xl shadow-xl flex items-center justify-center gap-2 cursor-pointer border border-yellow-400 uppercase"
              >
                <Flame size={20} fill="currentColor" /> Call UNO!
              </motion.button>
            )}

            {/* Turn Actions: Draw / Pass */}
            {isMyTurn && (
              <div className="bg-slate-950 border border-emerald-500/30 rounded-2xl p-3 text-center">
                <span className="text-xs font-bold text-emerald-400 block mb-2">⚡ It's Your Turn!</span>
                {hasDrawnThisTurn ? (
                  <motion.button
                    whileTap={{ scale: 0.95 }}
                    onClick={onPass}
                    className="w-full py-2 bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold rounded-xl border border-slate-700 cursor-pointer"
                  >
                    Keep & Pass Turn
                  </motion.button>
                ) : (
                  <p className="text-[10px] text-slate-500">Play a matching card or click the Draw Deck.</p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Human Player Hand Area (Fixed at bottom) */}
      <footer className="bg-slate-900/60 border border-slate-850 rounded-3xl p-4 md:p-6 shadow-2xl backdrop-blur-md relative overflow-hidden">
        {/* Decorative elements */}
        <div className="absolute -top-12 -right-12 w-32 h-32 bg-indigo-500/10 rounded-full blur-2xl pointer-events-none" />

        <div className="flex flex-col md:flex-row justify-between items-center mb-3 border-b border-slate-850 pb-3 gap-2">
          <div>
            <h3 className="text-sm font-extrabold font-display text-white tracking-wide flex items-center gap-1.5">
              Your Cards Hand{' '}
              <span className="text-xs bg-slate-950 px-2 py-0.5 rounded-full border border-slate-850 text-slate-400 font-mono">
                {selfCards.length} Cards
              </span>
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {isMyTurn
                ? 'Select a glowing card to play it!'
                : 'Waiting for your turn... Plan your next move!'}
            </p>
          </div>

          {/* Turn timer indicator or notice */}
          {isMyTurn && (
            <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 animate-pulse">
              <Sparkles size={14} /> Active Turn
            </div>
          )}
        </div>

        {/* Hand Cards List */}
        <div className="flex items-center gap-3 overflow-x-auto pb-4 pt-2 justify-center max-w-full">
          {selfCards.length === 0 ? (
            <p className="text-slate-500 text-sm italic py-6">Empty hand. Draw cards!</p>
          ) : (
            <div className="flex gap-2.5 px-4">
              {selfCards.map((card) => {
                const playable = isPlayable(card);
                return (
                  <div key={card.id} className="relative">
                    <CardWidget
                      card={card}
                      playable={playable}
                      onClick={() => handleCardClick(card)}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </footer>

      {/* Wild Color selection overlay */}
      <ColorChooser isOpen={selectedWildCardId !== null} onSelect={handleColorSelected} />

      {/* Winner Overlay Modal */}
      <AnimatePresence>
        {winnerId && (
          <div className="fixed inset-0 bg-slate-950/90 backdrop-blur-md z-50 flex flex-col items-center justify-center p-4">
            <motion.div
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.8, opacity: 0 }}
              className="bg-slate-900 border border-slate-850 p-8 rounded-3xl max-w-sm w-full text-center shadow-2xl relative"
            >
              <div className="text-6xl mb-4 animate-bounce">🏆</div>
              <h2 className="text-3xl font-black font-display text-white tracking-tight">
                Victory!
              </h2>
              <p className="text-slate-400 mt-2 mb-6 text-sm">
                The game has concluded.{' '}
                <strong className="text-emerald-400 font-semibold text-base block mt-1">
                  {players.find((p) => p.id === winnerId)?.name} is the champion!
                </strong>
              </p>

              <button
                onClick={onLeave}
                className="w-full py-4 bg-gradient-to-r from-red-500 via-amber-500 to-emerald-500 text-white font-extrabold font-display rounded-2xl text-lg hover:brightness-110 flex items-center justify-center gap-2 cursor-pointer shadow-xl border border-white/10"
              >
                Back to Lobby Menu
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
