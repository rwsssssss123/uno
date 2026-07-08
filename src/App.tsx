import { useEffect, useState, useRef } from 'react';
import { ClientGameState, CardColor } from './types';
import Lobby from './components/Lobby';
import GameBoard from './components/GameBoard';
import { motion, AnimatePresence } from 'motion/react';
import { AlertCircle, Wifi, WifiOff, RefreshCw } from 'lucide-react';

export default function App() {
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [roomState, setRoomState] = useState<ClientGameState | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reconnecting, setReconnecting] = useState(false);

  const socketRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const connectWebSocket = () => {
    // Determine the WS protocol based on window location
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}`;

    const ws = new WebSocket(wsUrl);
    socketRef.current = ws;

    ws.onopen = () => {
      setIsConnected(true);
      setErrorMsg(null);
      setReconnecting(false);
      console.log('Connected to UNO Server.');
    };

    ws.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data);

        switch (message.type) {
          case 'welcome':
            setPlayerId(message.playerId);
            break;
          case 'state_update':
            setRoomState(message.state);
            break;
          case 'error':
            setErrorMsg(message.message);
            // Clear error after 5 seconds
            setTimeout(() => {
              setErrorMsg(null);
            }, 5000);
            break;
        }
      } catch (e) {
        console.error('Error parsing WS message:', e);
      }
    };

    ws.onclose = () => {
      setIsConnected(false);
      // Attempt auto-reconnect if not explicitly closed
      if (!reconnecting) {
        setReconnecting(true);
        reconnectTimeoutRef.current = setTimeout(() => {
          connectWebSocket();
        }, 3000);
      }
    };

    ws.onerror = (err) => {
      console.error('WebSocket Error:', err);
    };
  };

  useEffect(() => {
    connectWebSocket();

    return () => {
      if (socketRef.current) {
        socketRef.current.close();
      }
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
    };
  }, []);

  const sendMessage = (msg: any) => {
    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify(msg));
    } else {
      setErrorMsg('Connection lost. Please wait to reconnect.');
    }
  };

  const handleJoin = (roomId: string, name: string) => {
    sendMessage({ type: 'join', roomId, name });
  };

  const handleReady = () => {
    sendMessage({ type: 'ready' });
  };

  const handleStartGame = () => {
    sendMessage({ type: 'start_game' });
  };

  const handlePlayCard = (cardId: string, chosenColor?: CardColor) => {
    sendMessage({ type: 'play_card', cardId, chosenColor });
  };

  const handleDrawCard = () => {
    sendMessage({ type: 'draw_card' });
  };

  const handlePass = () => {
    sendMessage({ type: 'pass' });
  };

  const handleCallUno = () => {
    sendMessage({ type: 'call_uno' });
  };

  const handleCatchUno = (targetPlayerId: string) => {
    sendMessage({ type: 'catch_uno', targetPlayerId });
  };

  const handleLeave = () => {
    sendMessage({ type: 'leave' });
    setRoomState(null);
    setErrorMsg(null);
  };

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
            {reconnecting ? (
              <>
                <RefreshCw size={14} className="animate-spin" />
                Connection lost! Attempting automatic reconnection...
              </>
            ) : (
              <>
                <WifiOff size={14} />
                Disconnected from UNO game server.
              </>
            )}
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
              />
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Footer Branding */}
      <footer className="text-center py-4 text-[10px] text-slate-600 font-mono tracking-widest border-t border-slate-900/40">
        POWERED BY WEBSOCKETS & REACT
      </footer>
    </div>
  );
}
