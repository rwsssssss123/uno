import { useEffect, useState, useRef } from 'react';
import { ClientGameState, CardColor, GameState } from './types';
import Lobby from './components/Lobby';
import GameBoard from './components/GameBoard';
import { motion, AnimatePresence } from 'motion/react';
import { AlertCircle, Wifi, WifiOff, RefreshCw } from 'lucide-react';
import { doc, onSnapshot, runTransaction } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  getCensoredState,
  joinRoom,
  readyPlayer,
  startGame,
  playCard,
  drawCard,
  passTurn,
  callUno,
  catchUno,
  leaveRoom,
  executeBotTurn,
  sendChatMessage,
  forceTimeoutAction,
} from './gameLogic';

const AVATARS = [
  '🦊', '🦁', '🐸', '🐨', '🐼', '🐵', '🐱', '🐶', '🐯', '🐰',
  '🐧', '🐦', '🦉', '🦄', '🐝', '🐞', '🐙', '🦖', '🐬', '🐳'
];

export default function App() {
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [roomState, setRoomState] = useState<ClientGameState | null>(null);
  const [rawGameState, setRawGameState] = useState<GameState | null>(null);
  const [isConnected, setIsConnected] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const unsubscribeRef = useRef<(() => void) | null>(null);

  // Initialize unique stable player ID from localStorage
  useEffect(() => {
    let savedId = localStorage.getItem('uno_player_id');
    if (!savedId) {
      savedId = `player_${Math.random().toString(36).substring(2, 11)}`;
      localStorage.setItem('uno_player_id', savedId);
    }
    setPlayerId(savedId);

    return () => {
      if (unsubscribeRef.current) {
        unsubscribeRef.current();
      }
    };
  }, []);

  // Generic transaction executor for multiplayer state changes
  const runActionTransaction = async (actionFn: (state: GameState) => GameState | null) => {
    if (!rawGameState) return;
    const roomRef = doc(db, 'rooms', rawGameState.roomId);
    try {
      await runTransaction(db, async (transaction) => {
        const roomDoc = await transaction.get(roomRef);
        if (!roomDoc.exists()) return;
        const currentState = roomDoc.data() as GameState;
        const nextState = actionFn(currentState);
        if (nextState === null) {
          transaction.delete(roomRef);
        } else {
          transaction.set(roomRef, nextState);
        }
      });
    } catch (err: any) {
      console.error('Multiplayer action failed:', err);
      try {
        handleFirestoreError(err, OperationType.WRITE, `rooms/${rawGameState.roomId}`);
      } catch (formattedError: any) {
        setErrorMsg('Action failed. Please try again.');
        setTimeout(() => setErrorMsg(null), 5000);
      }
    }
  };

  const handleJoin = async (targetRoomId: string, name: string) => {
    if (!playerId) return;
    setErrorMsg(null);
    setIsConnected(false);

    if (unsubscribeRef.current) {
      unsubscribeRef.current();
      unsubscribeRef.current = null;
    }

    const roomCode = targetRoomId.toUpperCase();
    const roomRef = doc(db, 'rooms', roomCode);

    try {
      await runTransaction(db, async (transaction) => {
        const roomDoc = await transaction.get(roomRef);

        if (!roomDoc.exists()) {
          // Create new room with the joining player as the first member
          const avatar = AVATARS[Math.floor(Math.random() * AVATARS.length)];
          const freshName = name ? name.trim() : `Player 1`;

          const initialGameState: GameState = {
            roomId: roomCode,
            players: [
              {
                id: playerId,
                name: freshName,
                isBot: false,
                cards: [],
                isReady: false,
                avatar,
              }
            ],
            deck: [],
            discardPile: [],
            currentTurn: 0,
            direction: 'clockwise',
            status: 'lobby',
            chosenColor: null,
            hasDrawnThisTurn: false,
            unoCalled: {},
            unoPenaltyPending: null,
            winnerId: null,
            lastAction: {
              playerId: playerId,
              text: `${freshName} created the room!`,
              timestamp: Date.now(),
            },
          };
          transaction.set(roomRef, initialGameState);
        } else {
          const currentState = roomDoc.data() as GameState;

          if (currentState.status === 'playing') {
            const firstBotIndex = currentState.players.findIndex((p) => p.isBot);
            if (firstBotIndex !== -1) {
              const updatedPlayers = [...currentState.players];
              const oldBot = updatedPlayers[firstBotIndex];
              const freshName = name ? name.trim() : `Player ${currentState.players.filter(p => !p.isBot).length + 1}`;

              const usedAvatars = currentState.players.map((p) => p.avatar);
              const availableAvatars = AVATARS.filter((a) => !usedAvatars.includes(a));
              const avatar = availableAvatars[Math.floor(Math.random() * availableAvatars.length)] || AVATARS[0];

              updatedPlayers[firstBotIndex] = {
                ...oldBot,
                id: playerId,
                name: freshName,
                isBot: false,
                avatar,
              };

              transaction.set(roomRef, {
                ...currentState,
                players: updatedPlayers,
                lastAction: {
                  playerId: playerId,
                  text: `🎮 ${freshName} took over ${oldBot.name}'s seat!`,
                  timestamp: Date.now(),
                }
              });
            } else {
              throw new Error('This room has already started and is full.');
            }
          } else {
            if (currentState.players.length >= 5) {
              throw new Error('Room is full (max 5 players).');
            }

            const freshName = name ? name.trim() : `Player ${currentState.players.length + 1}`;
            const usedAvatars = currentState.players.map((p) => p.avatar);
            const availableAvatars = AVATARS.filter((a) => !usedAvatars.includes(a));
            const avatar = availableAvatars[Math.floor(Math.random() * availableAvatars.length)] || AVATARS[0];

            const nextState = joinRoom(currentState, playerId, freshName, avatar);
            transaction.set(roomRef, nextState);
          }
        }
      });

      // Register live realtime listener
      const unsub = onSnapshot(roomRef, (snapshot) => {
        if (snapshot.exists()) {
          const fullState = snapshot.data() as GameState;
          setRawGameState(fullState);
          const censored = getCensoredState(fullState, playerId);
          setRoomState(censored);
          setIsConnected(true);
        } else {
          setRoomState(null);
          setRawGameState(null);
        }
      }, (err) => {
        console.error('Firestore listener error:', err);
        try {
          handleFirestoreError(err, OperationType.GET, `rooms/${roomCode}`);
        } catch (formattedError) {
          setErrorMsg('Failed to sync state with server.');
        }
      });

      unsubscribeRef.current = unsub;

    } catch (err: any) {
      console.error('Error joining room:', err);
      try {
        handleFirestoreError(err, OperationType.WRITE, `rooms/${roomCode}`);
      } catch (formattedError) {
        setErrorMsg(err.message || 'Failed to join room.');
        setTimeout(() => setErrorMsg(null), 5000);
      }
      setIsConnected(true);
    }
  };

  const handleReady = () => {
    runActionTransaction((state) => readyPlayer(state, playerId!));
  };

  const handleStartGame = () => {
    runActionTransaction((state) => startGame(state));
  };

  const handlePlayCard = (cardId: string, chosenColor?: CardColor) => {
    runActionTransaction((state) => playCard(state, playerId!, cardId, chosenColor));
  };

  const handleDrawCard = () => {
    runActionTransaction((state) => drawCard(state, playerId!));
  };

  const handlePass = () => {
    runActionTransaction((state) => passTurn(state, playerId!));
  };

  const handleCallUno = () => {
    runActionTransaction((state) => callUno(state, playerId!));
  };

  const handleCatchUno = (targetPlayerId: string) => {
    runActionTransaction((state) => catchUno(state, playerId!, targetPlayerId));
  };

  const handleLeave = () => {
    if (unsubscribeRef.current) {
      unsubscribeRef.current();
      unsubscribeRef.current = null;
    }
    runActionTransaction((state) => leaveRoom(state, playerId!));
    setRoomState(null);
    setRawGameState(null);
  };

  const handleSendMessage = (text: string) => {
    if (!playerId || !roomState) return;
    const selfPlayer = roomState.players.find((p) => p.id === playerId);
    runActionTransaction((state) => sendChatMessage(state, selfPlayer?.name || 'Player', text));
  };

  // Automated bot-turn loop: executed safely by the active human room host
  useEffect(() => {
    if (!roomState || roomState.status !== 'playing' || !rawGameState || !playerId) return;

    const currentTurnPlayer = rawGameState.players[rawGameState.currentTurn];
    if (!currentTurnPlayer || !currentTurnPlayer.isBot) return;

    // Designate the first active human player in the roster to trigger the bot's turn
    const firstHuman = rawGameState.players.find((p) => !p.isBot);
    if (!firstHuman || firstHuman.id !== playerId) return;

    const timer = setTimeout(async () => {
      try {
        await runTransaction(db, async (transaction) => {
          const roomRef = doc(db, 'rooms', rawGameState.roomId);
          const roomDoc = await transaction.get(roomRef);
          if (!roomDoc.exists()) return;

          const currentState = roomDoc.data() as GameState;
          if (currentState.status !== 'playing') return;

          const activePlayer = currentState.players[currentState.currentTurn];
          if (!activePlayer || !activePlayer.isBot) return;

          const nextState = executeBotTurn(currentState);
          transaction.set(roomRef, nextState);
        });
      } catch (err) {
        console.error('Error executing bot turn:', err);
        try {
          handleFirestoreError(err, OperationType.WRITE, `rooms/${rawGameState.roomId}`);
        } catch (formattedError) {
          // Silent catch for background bots
        }
      }
    }, 1500);

    return () => clearTimeout(timer);
  }, [roomState, rawGameState, playerId]);

  // Automated turn-timeout check loop: monitored by the active host
  useEffect(() => {
    if (!roomState || roomState.status !== 'playing' || !rawGameState || !playerId) return;

    const currentTurnPlayer = rawGameState.players[rawGameState.currentTurn];
    if (!currentTurnPlayer || currentTurnPlayer.isBot) return; // Bots play automatically via execution loop

    // Only host triggers the timeout action (first human player)
    const firstHuman = rawGameState.players.find((p) => !p.isBot);
    if (!firstHuman || firstHuman.id !== playerId) return;

    const turnStart = rawGameState.turnStartedAt || Date.now();
    const checkTimeout = async () => {
      const elapsed = Date.now() - turnStart;
      if (elapsed >= 60000) { // 60 seconds
        try {
          await runTransaction(db, async (transaction) => {
            const roomRef = doc(db, 'rooms', rawGameState.roomId);
            const roomDoc = await transaction.get(roomRef);
            if (!roomDoc.exists()) return;

            const currentState = roomDoc.data() as GameState;
            if (currentState.status !== 'playing') return;

            // Make sure turn is still the same human player
            const activePlayer = currentState.players[currentState.currentTurn];
            if (!activePlayer || activePlayer.id !== currentTurnPlayer.id) return;

            const nextState = forceTimeoutAction(currentState, activePlayer.id);
            transaction.set(roomRef, nextState);
          });
        } catch (err) {
          console.error('Error enforcing turn timeout:', err);
        }
      }
    };

    const intervalId = setInterval(checkTimeout, 1000);
    return () => clearInterval(intervalId);
  }, [roomState, rawGameState, playerId]);

  return (
    <div className="relative min-h-screen bg-uno-radial selection:bg-purple-500 selection:text-white overflow-hidden flex flex-col justify-between">
      {/* Network Status indicator banner */}
      <AnimatePresence>
        {!isConnected && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="fixed top-0 left-0 right-0 z-50 bg-red-600 text-white font-bold text-center py-2 text-xs flex items-center justify-center gap-2 shadow"
          >
            <RefreshCw size={14} className="animate-spin" />
            Connecting to real-time sync database...
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Error Toast Notification */}
      <AnimatePresence>
        {errorMsg && (
          <motion.div
            initial={{ opacity: 0, y: 50, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.9 }}
            className="fixed bottom-6 right-6 z-50 bg-slate-900 border border-red-500/50 p-4 rounded-2xl shadow-2xl flex items-center gap-3 max-w-sm"
          >
            <div className="p-2 bg-red-500/10 rounded-xl text-red-500">
              <AlertCircle size={20} />
            </div>
            <div>
              <h4 className="text-xs font-bold text-white uppercase tracking-wider">Warning</h4>
              <p className="text-xs text-slate-300 mt-0.5">{errorMsg}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content View Switcher */}
      <main className="flex-1 flex flex-col justify-center py-6">
        <AnimatePresence mode="wait">
          {!roomState || roomState.status === 'lobby' ? (
            <motion.div
              key="lobby"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <Lobby
                roomState={roomState}
                selfId={playerId}
                onJoin={handleJoin}
                onReady={handleReady}
                onStartGame={handleStartGame}
              />
            </motion.div>
          ) : (
            <motion.div
              key="gameplay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <GameBoard
                state={roomState}
                selfId={playerId || ''}
                onPlayCard={handlePlayCard}
                onDrawCard={handleDrawCard}
                onPass={handlePass}
                onCallUno={handleCallUno}
                onCatchUno={handleCatchUno}
                onLeave={handleLeave}
                onSendMessage={handleSendMessage}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Footer Branding */}
      <footer className="text-center py-4 text-[10px] text-slate-600 font-mono tracking-widest border-t border-slate-900/40">
        POWERED BY FIREBASE & VERCEL
      </footer>
    </div>
  );
}
