import React, { useState } from 'react';
import { ClientGameState } from '../types';
import { motion } from 'motion/react';
import { Play, Check, X, ShieldAlert, ArrowRight, RefreshCw, UserCheck, Copy } from 'lucide-react';

interface LobbyProps {
  roomState: ClientGameState | null;
  selfId: string | null;
  onJoin: (roomId: string, name: string) => void;
  onReady: () => void;
  onStartGame: () => void;
}

export default function Lobby({ roomState, selfId, onJoin, onReady, onStartGame }: LobbyProps) {
  const [name, setName] = useState('');
  const [roomId, setRoomId] = useState('');
  const [copied, setCopied] = useState(false);

  const handleCopyCode = () => {
    if (!roomState) return;
    navigator.clipboard.writeText(roomState.roomId);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Auto generate a random short room code
  const handleRandomRoom = () => {
    const code = Math.random().toString(36).substring(2, 7).toUpperCase();
    setRoomId(code);
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomId.trim()) return;
    onJoin(roomId.trim().toUpperCase(), name.trim());
  };

  const selfPlayer = roomState?.players.find((p) => p.id === selfId);
  const everyoneReady = roomState?.players.every((p) => p.isReady) && (roomState?.players.length ?? 0) > 0;

  // View: Not joined any room yet
  if (!roomState) {
    return (
      <div className="w-full max-w-lg mx-auto p-4 flex flex-col justify-center min-h-[80vh]">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-slate-900/80 border border-slate-800 rounded-3xl p-8 md:p-10 shadow-2xl backdrop-blur-lg text-center"
        >
          {/* Logo / Heading */}
          <div className="flex flex-col items-center mb-8">
            <motion.div
              animate={{ rotate: [0, -5, 5, 0] }}
              transition={{ repeat: Infinity, duration: 6, ease: 'easeInOut' }}
              className="relative w-24 h-24 bg-gradient-to-tr from-red-600 via-amber-500 to-blue-600 rounded-3xl shadow-xl flex items-center justify-center border-4 border-slate-800 rotate-12 mb-4"
            >
              <span className="font-extrabold font-display text-4xl text-white tracking-tighter drop-shadow-lg">
                UNO
              </span>
            </motion.div>
            <h1 className="text-4xl font-extrabold font-display tracking-tight text-white">
              Multiplayer UNO
            </h1>
            <p className="text-slate-400 mt-2 text-sm max-w-sm">
              Create a custom room, invite friends, or battle against intelligent CPU bots. Supports up to 5 real-time players!
            </p>
          </div>

          <form onSubmit={handleJoinSubmit} className="space-y-5 text-left">
            <div>
              <label className="block text-slate-300 font-medium text-xs uppercase tracking-wider mb-2">
                Your Nickname
              </label>
              <input
                type="text"
                maxLength={14}
                required
                placeholder="Enter display name..."
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-2xl px-5 py-4 text-white placeholder-slate-600 focus:outline-none focus:border-purple-500 transition-colors duration-150"
              />
            </div>

            <div>
              <label className="block text-slate-300 font-medium text-xs uppercase tracking-wider mb-2">
                Room Code
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={10}
                  required
                  placeholder="e.g. LOBBY"
                  value={roomId}
                  onChange={(e) => setRoomId(e.target.value)}
                  className="flex-1 bg-slate-950 border border-slate-800 rounded-2xl px-5 py-4 text-white placeholder-slate-600 focus:outline-none focus:border-purple-500 transition-colors duration-150 uppercase font-mono tracking-widest text-center text-lg"
                />
                <button
                  type="button"
                  onClick={handleRandomRoom}
                  className="bg-slate-850 hover:bg-slate-800 text-slate-300 px-4 rounded-2xl border border-slate-800 flex items-center justify-center transition-colors duration-150 cursor-pointer"
                  title="Generate Random Code"
                >
                  <RefreshCw size={20} />
                </button>
              </div>
            </div>

            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              type="submit"
              className="w-full py-4 mt-2 bg-gradient-to-r from-red-500 via-amber-500 to-emerald-500 text-white font-extrabold font-display rounded-2xl text-lg hover:brightness-110 flex items-center justify-center gap-2 cursor-pointer shadow-xl"
            >
              Enter Game Lobby
              <ArrowRight size={20} />
            </motion.button>
          </form>
        </motion.div>
      </div>
    );
  }

  // View: In Room Lobby, waiting for start
  return (
    <div className="w-full max-w-xl mx-auto p-4 flex flex-col justify-center min-h-[80vh]">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="bg-slate-900/85 border border-slate-800 rounded-3xl p-8 md:p-10 shadow-2xl backdrop-blur-lg"
      >
        {/* Header */}
        <div className="flex justify-between items-center border-b border-slate-800 pb-6 mb-6">
          <div>
            <span className="text-slate-500 font-bold text-xs uppercase tracking-widest">
              Game Room Lobby
            </span>
            <h2 className="text-3xl font-extrabold font-display tracking-tight text-white flex items-center gap-2 flex-wrap">
              Room:{' '}
              <span className="text-emerald-400 font-mono select-all font-semibold tracking-wider">
                {roomState.roomId}
              </span>
              <button
                type="button"
                onClick={handleCopyCode}
                className="bg-slate-950 hover:bg-slate-800 text-slate-400 hover:text-white p-2 rounded-xl text-xs border border-slate-850 flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer ml-1"
                title="Copy Room Code to clipboard"
              >
                {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                <span className="text-[10px] font-bold">{copied ? 'Copied!' : 'Copy'}</span>
              </button>
            </h2>
          </div>
          <div className="bg-slate-950 px-4 py-2 rounded-2xl border border-slate-800 text-center font-mono text-xs">
            <span className="text-slate-400">Players:</span>{' '}
            <strong className="text-white font-bold">{roomState.players.length}/5</strong>
          </div>
        </div>

        {/* Players List */}
        <div className="space-y-3 mb-8">
          <p className="text-slate-400 text-sm font-medium mb-1">Connected Players:</p>
          {roomState.players.map((player) => {
            const isMe = player.id === selfId;
            return (
              <motion.div
                key={player.id}
                initial={{ x: -10, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                className={`flex items-center justify-between p-4 rounded-2xl border transition-all duration-200 ${
                  isMe
                    ? 'bg-slate-950/90 border-emerald-500/50 shadow-md'
                    : 'bg-slate-950/40 border-slate-800/80'
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className="text-3xl filter drop-shadow select-none">{player.avatar}</span>
                  <div className="flex flex-col">
                    <span className="font-bold text-white flex items-center gap-1.5">
                      {player.name}
                      {isMe && (
                        <span className="text-[10px] bg-emerald-500/20 text-emerald-400 font-semibold px-1.5 py-0.5 rounded-full uppercase tracking-wider">
                          You
                        </span>
                      )}
                    </span>
                    <span className="text-slate-500 text-xs">
                      {player.isBot ? 'Computer Bot' : 'Human Player'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center">
                  {player.isReady ? (
                    <span className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 font-semibold rounded-xl text-xs">
                      <Check size={14} /> Ready
                    </span>
                  ) : (
                    <span className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500/10 text-amber-400 border border-amber-500/30 font-semibold rounded-xl text-xs">
                      <X size={14} /> Waiting
                    </span>
                  )}
                </div>
              </motion.div>
            );
          })}

          {/* Prompt explaining bots */}
          {roomState.players.length < 5 && (
            <div className="flex items-start gap-2.5 bg-slate-950/30 border border-slate-850 p-4 rounded-2xl text-xs text-slate-400">
              <ShieldAlert size={16} className="text-amber-500 shrink-0 mt-0.5" />
              <p>
                Lobby currently has {roomState.players.length} players. Any vacant slots up to 5 players will be auto-filled by smart computer CPU bots as soon as the game begins.
              </p>
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row gap-3">
          {selfPlayer && (
            <motion.button
              whileTap={{ scale: 0.98 }}
              onClick={onReady}
              className={`flex-1 py-4 px-6 font-extrabold font-display rounded-2xl flex items-center justify-center gap-2 cursor-pointer border transition-all duration-200 ${
                selfPlayer.isReady
                  ? 'bg-emerald-500 hover:bg-emerald-600 text-white border-emerald-400 shadow-lg'
                  : 'bg-slate-950 hover:bg-slate-850 text-slate-200 border-slate-800'
              }`}
            >
              {selfPlayer.isReady ? (
                <>
                  <UserCheck size={18} />
                  Ready Up (On)
                </>
              ) : (
                <>
                  <X size={18} />
                  Not Ready
                </>
              )}
            </motion.button>
          )}

          <motion.button
            whileTap={{ scale: 0.98 }}
            onClick={onStartGame}
            disabled={!everyoneReady && roomState.players.length < 5}
            className={`flex-1 py-4 px-6 font-extrabold font-display rounded-2xl flex items-center justify-center gap-2 transition-all duration-200 cursor-pointer ${
              everyoneReady || roomState.players.length >= 5
                ? 'bg-gradient-to-r from-purple-500 to-indigo-600 text-white shadow-xl hover:brightness-110 border border-indigo-400'
                : 'bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-850'
            }`}
          >
            <Play size={18} />
            Start Game
          </motion.button>
        </div>

        {!everyoneReady && (
          <p className="text-center text-slate-500 text-xs mt-4">
            Waiting for all human players to set themselves to <strong>Ready</strong> to start!
          </p>
        )}
      </motion.div>
    </div>
  );
}
