import express from 'express';
import path from 'path';
import http from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import { Card, CardColor, Player, GameState, GameEvent, ServerMessage } from './src/types';
import {
  createDeck,
  shuffle,
  getNextPlayerIndex,
  isValidPlay,
  getCensoredState,
  getBestBotPlay,
} from './src/gameLogic';

const app = express();
const server = http.createServer(app);
const PORT = 3000;

// Health API
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

// Store all active rooms
const rooms = new Map<string, GameState>();

// Map to track which connection goes to which player/room
interface ClientInfo {
  ws: WebSocket;
  playerId: string;
  roomId: string | null;
}
const activeConnections = new Map<string, ClientInfo>(); // key: playerId

// List of fun avatars for players/bots
const AVATARS = ['🦊', '🐨', '🦁', '🐯', '🐼', '🐸', '🐙', '🦄', '🦖', '🐝', '🐧', '🦉', '🦋', '🐵', '🐱'];

// Set up WebSocket Server
const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (request, socket, head) => {
  wss.handleUpgrade(request, socket, head, (ws) => {
    wss.emit('connection', ws, request);
  });
});

function broadcastToRoom(roomId: string) {
  const room = rooms.get(roomId);
  if (!room) return;

  room.players.forEach((player) => {
    if (!player.isBot) {
      const conn = activeConnections.get(player.id);
      if (conn && conn.ws.readyState === WebSocket.OPEN) {
        const censored = getCensoredState(room, player.id);
        const msg: ServerMessage = {
          type: 'state_update',
          state: censored,
          selfId: player.id,
        };
        conn.ws.send(JSON.stringify(msg));
      }
    }
  });
}

function sendError(ws: WebSocket, message: string) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'error', message }));
  }
}

// Ensure the deck is refreshed if running low
function checkDeckRefill(state: GameState) {
  if (state.deck.length < 10) {
    const topDiscard = state.discardPile[state.discardPile.length - 1];
    // Keep the top card in discard pile, shuffle the rest back to deck
    const pileToShuffle = state.discardPile.slice(0, -1);
    state.discardPile = [topDiscard];

    // Reset card states if needed (mostly ids remain, color is original anyway)
    const reshuffled = shuffle(pileToShuffle);
    state.deck = [...reshuffled, ...state.deck];

    state.lastAction = {
      playerId: 'system',
      text: '♻️ Discard pile reshuffled back into the draw deck.',
      timestamp: Date.now(),
    };
  }
}

// Run bot turns with delay
function triggerBotTurn(roomId: string) {
  const room = rooms.get(roomId);
  if (!room || room.status !== 'playing') return;

  const activePlayer = room.players[room.currentTurn];
  if (!activePlayer || !activePlayer.isBot) return;

  // Bot makes a move after a realistic thinking delay (1.8s)
  setTimeout(() => {
    const currentRoom = rooms.get(roomId);
    if (!currentRoom || currentRoom.status !== 'playing') return;

    const bot = currentRoom.players[currentRoom.currentTurn];
    if (!bot || bot.id !== activePlayer.id) return; // Turn changed or player updated in interim

    const topCard = currentRoom.discardPile[currentRoom.discardPile.length - 1];
    const botMove = getBestBotPlay(bot, topCard, currentRoom.chosenColor);

    if (botMove) {
      const { card, chosenColor } = botMove;

      // Bot plays the card
      bot.cards = bot.cards.filter((c) => c.id !== card.id);
      currentRoom.discardPile.push(card);
      currentRoom.chosenColor = chosenColor || null;
      currentRoom.hasDrawnThisTurn = false;

      // Handle action card side-effects
      let actionText = `played a ${card.color.toUpperCase()} ${card.value.toUpperCase()}`;
      if (card.color === 'wild') {
        actionText = `played WILD (chosen color: ${chosenColor?.toUpperCase()})`;
      }

      currentRoom.lastAction = {
        playerId: bot.id,
        text: `${bot.name} ${actionText}`,
        timestamp: Date.now(),
      };

      // UNO call decision: if down to 1 card, bot has a 92% chance to call UNO correctly
      if (bot.cards.length === 1) {
        const callsUno = Math.random() < 0.92;
        if (callsUno) {
          currentRoom.unoCalled[bot.id] = true;
          currentRoom.unoPenaltyPending = null;
          currentRoom.lastAction = {
            playerId: bot.id,
            text: `📣 ${bot.name} called UNO!`,
            timestamp: Date.now(),
          };
        } else {
          currentRoom.unoCalled[bot.id] = false;
          currentRoom.unoPenaltyPending = bot.id; // Humans can catch it!
        }
      }

      // Check if won
      if (bot.cards.length === 0) {
        currentRoom.status = 'gameover';
        currentRoom.winnerId = bot.id;
        currentRoom.lastAction = {
          playerId: bot.id,
          text: `👑 ${bot.name} WON the game!`,
          timestamp: Date.now(),
        };
        broadcastToRoom(roomId);
        return;
      }

      // Special card rules for turn order
      if (card.value === 'skip') {
        currentRoom.currentTurn = getNextPlayerIndex(currentRoom.currentTurn, currentRoom.direction, currentRoom.players.length, 2);
        const skipped = currentRoom.players[getNextPlayerIndex(currentRoom.currentTurn, currentRoom.direction, currentRoom.players.length, -1)];
        currentRoom.lastAction.text += ` and skipped ${skipped.name}!`;
      } else if (card.value === 'reverse') {
        if (currentRoom.players.length === 2) {
          currentRoom.currentTurn = getNextPlayerIndex(currentRoom.currentTurn, currentRoom.direction, currentRoom.players.length, 2);
        } else {
          currentRoom.direction = currentRoom.direction === 'clockwise' ? 'counter-clockwise' : 'clockwise';
          currentRoom.currentTurn = getNextPlayerIndex(currentRoom.currentTurn, currentRoom.direction, currentRoom.players.length);
        }
        currentRoom.lastAction.text += ` (direction reversed!)`;
      } else if (card.value === 'draw2') {
        const nextIdx = getNextPlayerIndex(currentRoom.currentTurn, currentRoom.direction, currentRoom.players.length);
        const penaltyPlayer = currentRoom.players[nextIdx];
        
        // Draw 2
        for (let i = 0; i < 2; i++) {
          checkDeckRefill(currentRoom);
          const drawn = currentRoom.deck.pop();
          if (drawn) penaltyPlayer.cards.push(drawn);
        }
        currentRoom.unoCalled[penaltyPlayer.id] = false; // reset UNO if drew cards

        currentRoom.currentTurn = getNextPlayerIndex(currentRoom.currentTurn, currentRoom.direction, currentRoom.players.length, 2);
        currentRoom.lastAction.text += ` forcing ${penaltyPlayer.name} to draw 2 and skip!`;
      } else if (card.value === 'draw4') {
        const nextIdx = getNextPlayerIndex(currentRoom.currentTurn, currentRoom.direction, currentRoom.players.length);
        const penaltyPlayer = currentRoom.players[nextIdx];

        // Draw 4
        for (let i = 0; i < 4; i++) {
          checkDeckRefill(currentRoom);
          const drawn = currentRoom.deck.pop();
          if (drawn) penaltyPlayer.cards.push(drawn);
        }
        currentRoom.unoCalled[penaltyPlayer.id] = false; // reset UNO if drew cards

        currentRoom.currentTurn = getNextPlayerIndex(currentRoom.currentTurn, currentRoom.direction, currentRoom.players.length, 2);
        currentRoom.lastAction.text += ` and forced ${penaltyPlayer.name} to draw 4 and skip!`;
      } else {
        // Normal card
        currentRoom.currentTurn = getNextPlayerIndex(currentRoom.currentTurn, currentRoom.direction, currentRoom.players.length);
      }

    } else {
      // Bot has no playable card, must draw
      checkDeckRefill(currentRoom);
      const drawnCard = currentRoom.deck.pop();
      if (drawnCard) {
        bot.cards.push(drawnCard);
        currentRoom.unoCalled[bot.id] = false; // Reset UNO status
        
        // Check if drawn card can be played instantly
        if (isValidPlay(drawnCard, topCard, currentRoom.chosenColor)) {
          // Play it!
          bot.cards = bot.cards.filter((c) => c.id !== drawnCard.id);
          currentRoom.discardPile.push(drawnCard);
          
          let botChosenColor: CardColor | undefined;
          if (drawnCard.color === 'wild') {
            // Find most frequent color in hand
            const counts = bot.cards.reduce((acc, c) => {
              if (c.color !== 'wild') acc[c.color] = (acc[c.color] || 0) + 1;
              return acc;
            }, {} as { [key in CardColor]?: number });
            botChosenColor = (['red', 'yellow', 'green', 'blue'] as CardColor[]).reduce((a, b) => (counts[a] || 0) > (counts[b] || 0) ? a : b);
            currentRoom.chosenColor = botChosenColor;
          }

          let actionText = `drew & played a ${drawnCard.color.toUpperCase()} ${drawnCard.value.toUpperCase()}`;
          if (drawnCard.color === 'wild') {
            actionText = `drew & played WILD (chosen color: ${botChosenColor?.toUpperCase()})`;
          }

          currentRoom.lastAction = {
            playerId: bot.id,
            text: `${bot.name} ${actionText}`,
            timestamp: Date.now(),
          };

          if (bot.cards.length === 1) {
            const callsUno = Math.random() < 0.92;
            if (callsUno) {
              currentRoom.unoCalled[bot.id] = true;
              currentRoom.unoPenaltyPending = null;
              currentRoom.lastAction = {
                playerId: bot.id,
                text: `📣 ${bot.name} called UNO!`,
                timestamp: Date.now(),
              };
            } else {
              currentRoom.unoCalled[bot.id] = false;
              currentRoom.unoPenaltyPending = bot.id;
            }
          }

          if (bot.cards.length === 0) {
            currentRoom.status = 'gameover';
            currentRoom.winnerId = bot.id;
            currentRoom.lastAction = {
              playerId: bot.id,
              text: `👑 ${bot.name} WON the game!`,
              timestamp: Date.now(),
            };
            broadcastToRoom(roomId);
            return;
          }

          // Move turns
          if (drawnCard.value === 'skip') {
            currentRoom.currentTurn = getNextPlayerIndex(currentRoom.currentTurn, currentRoom.direction, currentRoom.players.length, 2);
          } else if (drawnCard.value === 'reverse') {
            if (currentRoom.players.length === 2) {
              currentRoom.currentTurn = getNextPlayerIndex(currentRoom.currentTurn, currentRoom.direction, currentRoom.players.length, 2);
            } else {
              currentRoom.direction = currentRoom.direction === 'clockwise' ? 'counter-clockwise' : 'clockwise';
              currentRoom.currentTurn = getNextPlayerIndex(currentRoom.currentTurn, currentRoom.direction, currentRoom.players.length);
            }
          } else if (drawnCard.value === 'draw2') {
            const nextIdx = getNextPlayerIndex(currentRoom.currentTurn, currentRoom.direction, currentRoom.players.length);
            const penaltyPlayer = currentRoom.players[nextIdx];
            for (let i = 0; i < 2; i++) {
              checkDeckRefill(currentRoom);
              const drawn = currentRoom.deck.pop();
              if (drawn) penaltyPlayer.cards.push(drawn);
            }
            currentRoom.unoCalled[penaltyPlayer.id] = false;
            currentRoom.currentTurn = getNextPlayerIndex(currentRoom.currentTurn, currentRoom.direction, currentRoom.players.length, 2);
          } else if (drawnCard.value === 'draw4') {
            const nextIdx = getNextPlayerIndex(currentRoom.currentTurn, currentRoom.direction, currentRoom.players.length);
            const penaltyPlayer = currentRoom.players[nextIdx];
            for (let i = 0; i < 4; i++) {
              checkDeckRefill(currentRoom);
              const drawn = currentRoom.deck.pop();
              if (drawn) penaltyPlayer.cards.push(drawn);
            }
            currentRoom.unoCalled[penaltyPlayer.id] = false;
            currentRoom.currentTurn = getNextPlayerIndex(currentRoom.currentTurn, currentRoom.direction, currentRoom.players.length, 2);
          } else {
            currentRoom.currentTurn = getNextPlayerIndex(currentRoom.currentTurn, currentRoom.direction, currentRoom.players.length);
          }

        } else {
          // Drawn card not playable, bot has to pass
          currentRoom.lastAction = {
            playerId: bot.id,
            text: `${bot.name} drew a card and passed`,
            timestamp: Date.now(),
          };
          currentRoom.currentTurn = getNextPlayerIndex(currentRoom.currentTurn, currentRoom.direction, currentRoom.players.length);
        }
      }
    }

    currentRoom.hasDrawnThisTurn = false;
    checkDeckRefill(currentRoom);
    broadcastToRoom(roomId);

    // If next player is also a bot, trigger their turn recursively
    triggerBotTurn(roomId);
  }, 1800);
}

wss.on('connection', (ws) => {
  // Generate unique player ID on connection
  const playerId = `player_${Math.random().toString(36).substr(2, 9)}`;
  activeConnections.set(playerId, { ws, playerId, roomId: null });

  // Send welcome
  ws.send(JSON.stringify({ type: 'welcome', playerId }));

  ws.on('message', (message) => {
    try {
      const data: GameEvent = JSON.parse(message.toString());
      const clientInfo = activeConnections.get(playerId);
      if (!clientInfo) return;

      switch (data.type) {
        case 'join': {
          const { roomId, name } = data;
          
          // Leave old room if any
          if (clientInfo.roomId) {
            handleLeave(playerId, clientInfo.roomId);
          }

          clientInfo.roomId = roomId;
          let room = rooms.get(roomId);

          if (!room) {
            // Create new room
            room = {
              roomId,
              players: [],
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
              lastAction: null,
            };
            rooms.set(roomId, room);
          }

          // Check if game is already active
          if (room.status === 'playing') {
            // Check if there's a bot we can replace or let them join as player?
            // To make it fun, if there is an active Bot player, we can let this human take over that bot!
            const firstBot = room.players.find((p) => p.isBot);
            if (firstBot) {
              firstBot.id = playerId;
              firstBot.name = name || `Player ${room.players.filter(p => !p.isBot).length + 1}`;
              firstBot.isBot = false;
              firstBot.avatar = AVATARS[Math.floor(Math.random() * AVATARS.length)];
              room.lastAction = {
                playerId,
                text: `🎮 ${firstBot.name} took over ${firstBot.name}'s position!`,
                timestamp: Date.now(),
              };
              broadcastToRoom(roomId);
              return;
            } else {
              sendError(ws, 'This room has already started and is full.');
              return;
            }
          }

          if (room.players.length >= 5) {
            sendError(ws, 'Room is full (max 5 players).');
            return;
          }

          // Add player
          const freshName = name ? name.trim() : `Player ${room.players.length + 1}`;
          const usedAvatars = room.players.map((p) => p.avatar);
          const availableAvatars = AVATARS.filter((a) => !usedAvatars.includes(a));
          const avatar = availableAvatars[Math.floor(Math.random() * availableAvatars.length)] || AVATARS[0];

          const newPlayer: Player = {
            id: playerId,
            name: freshName,
            isBot: false,
            cards: [],
            isReady: false,
            avatar,
          };

          room.players.push(newPlayer);
          room.lastAction = {
            playerId,
            text: `${freshName} joined the lobby!`,
            timestamp: Date.now(),
          };

          broadcastToRoom(roomId);
          break;
        }

        case 'ready': {
          const rId = clientInfo.roomId;
          if (!rId) return;
          const room = rooms.get(rId);
          if (!room || room.status !== 'lobby') return;

          const player = room.players.find((p) => p.id === playerId);
          if (player) {
            player.isReady = !player.isReady;
            broadcastToRoom(rId);
          }
          break;
        }

        case 'start_game': {
          const rId = clientInfo.roomId;
          if (!rId) return;
          const room = rooms.get(rId);
          if (!room || room.status !== 'lobby') return;

          // Start game: Auto-fill remaining players with bots up to exactly 5 players
          const botsNeeded = 5 - room.players.length;
          const botNames = ['Pixel Bot', 'Byte Bot', 'Turbo Bot', 'Zen Bot', 'Mega Bot', 'Chip Bot', 'Cosmo Bot'];
          
          for (let i = 0; i < botsNeeded; i++) {
            const usedAvatars = room.players.map((p) => p.avatar);
            const availableAvatars = AVATARS.filter((a) => !usedAvatars.includes(a));
            const avatar = availableAvatars[Math.floor(Math.random() * availableAvatars.length)] || AVATARS[0];
            
            room.players.push({
              id: `bot_${Math.random().toString(36).substr(2, 9)}`,
              name: botNames[i % botNames.length],
              isBot: true,
              cards: [],
              isReady: true,
              avatar,
            });
          }

          // Initial setup
          let fullDeck = createDeck();
          fullDeck = shuffle(fullDeck);

          // Deal 7 cards to each
          room.players.forEach((player) => {
            player.cards = [];
            for (let i = 0; i < 7; i++) {
              const card = fullDeck.pop();
              if (card) player.cards.push(card);
            }
          });

          // Draw active card until we get a regular colored number card
          let topCard: Card | undefined;
          let tempDiscard: Card[] = [];
          while (fullDeck.length > 0) {
            const c = fullDeck.pop();
            if (c) {
              if (c.color !== 'wild' && !['skip', 'reverse', 'draw2'].includes(c.value)) {
                topCard = c;
                break;
              } else {
                tempDiscard.push(c);
              }
            }
          }

          // Return temp discard cards back and shuffle
          fullDeck = [...tempDiscard, ...fullDeck];
          fullDeck = shuffle(fullDeck);

          if (!topCard) {
            topCard = { id: 'fallback', color: 'red', value: '5' };
          }

          room.deck = fullDeck;
          room.discardPile = [topCard];
          room.currentTurn = 0;
          room.direction = 'clockwise';
          room.status = 'playing';
          room.chosenColor = null;
          room.hasDrawnThisTurn = false;
          room.winnerId = null;
          room.unoCalled = {};
          room.unoPenaltyPending = null;
          room.lastAction = {
            playerId: 'system',
            text: `🔥 The battle starts! Top card: ${topCard.color.toUpperCase()} ${topCard.value.toUpperCase()}`,
            timestamp: Date.now(),
          };

          broadcastToRoom(rId);

          // If first player is bot, trigger bot logic
          triggerBotTurn(rId);
          break;
        }

        case 'play_card': {
          const rId = clientInfo.roomId;
          if (!rId) return;
          const room = rooms.get(rId);
          if (!room || room.status !== 'playing') return;

          // Must be this player's turn
          const activePlayer = room.players[room.currentTurn];
          if (activePlayer.id !== playerId) {
            sendError(ws, "It's not your turn!");
            return;
          }

          const { cardId, chosenColor } = data;
          const cardIndex = activePlayer.cards.findIndex((c) => c.id === cardId);
          if (cardIndex === -1) {
            sendError(ws, 'Card not found in your hand.');
            return;
          }

          const card = activePlayer.cards[cardIndex];
          const topDiscard = room.discardPile[room.discardPile.length - 1];

          // Validate rule
          if (!isValidPlay(card, topDiscard, room.chosenColor)) {
            sendError(ws, 'Invalid card selection! Must match color, number, or play a wild card.');
            return;
          }

          // Execute play
          activePlayer.cards.splice(cardIndex, 1);
          room.discardPile.push(card);
          room.chosenColor = chosenColor || null;
          room.hasDrawnThisTurn = false;

          let actionText = `played a ${card.color.toUpperCase()} ${card.value.toUpperCase()}`;
          if (card.color === 'wild') {
            actionText = `played WILD (chosen color: ${chosenColor?.toUpperCase()})`;
          }

          room.lastAction = {
            playerId,
            text: `${activePlayer.name} ${actionText}`,
            timestamp: Date.now(),
          };

          // Handle 1 card warning (UNO check)
          if (activePlayer.cards.length === 1) {
            // Human player had a short window to declare UNO
            // If they did NOT call it yet, they are vulnerable to penalty
            if (!room.unoCalled[playerId]) {
              room.unoPenaltyPending = playerId;
            }
          }

          // Check Win Condition
          if (activePlayer.cards.length === 0) {
            room.status = 'gameover';
            room.winnerId = playerId;
            room.lastAction = {
              playerId,
              text: `👑 ${activePlayer.name} WON the match!`,
              timestamp: Date.now(),
            };
            broadcastToRoom(rId);
            return;
          }

          // Card effects
          if (card.value === 'skip') {
            room.currentTurn = getNextPlayerIndex(room.currentTurn, room.direction, room.players.length, 2);
            const skipped = room.players[getNextPlayerIndex(room.currentTurn, room.direction, room.players.length, -1)];
            room.lastAction.text += ` skipping ${skipped.name}!`;
          } else if (card.value === 'reverse') {
            if (room.players.length === 2) {
              room.currentTurn = getNextPlayerIndex(room.currentTurn, room.direction, room.players.length, 2);
            } else {
              room.direction = room.direction === 'clockwise' ? 'counter-clockwise' : 'clockwise';
              room.currentTurn = getNextPlayerIndex(room.currentTurn, room.direction, room.players.length);
            }
            room.lastAction.text += ` (direction reversed!)`;
          } else if (card.value === 'draw2') {
            const nextIdx = getNextPlayerIndex(room.currentTurn, room.direction, room.players.length);
            const penaltyPlayer = room.players[nextIdx];
            for (let i = 0; i < 2; i++) {
              checkDeckRefill(room);
              const drawn = room.deck.pop();
              if (drawn) penaltyPlayer.cards.push(drawn);
            }
            room.unoCalled[penaltyPlayer.id] = false;

            room.currentTurn = getNextPlayerIndex(room.currentTurn, room.direction, room.players.length, 2);
            room.lastAction.text += ` forcing ${penaltyPlayer.name} to draw 2 and skip!`;
          } else if (card.value === 'draw4') {
            const nextIdx = getNextPlayerIndex(room.currentTurn, room.direction, room.players.length);
            const penaltyPlayer = room.players[nextIdx];
            for (let i = 0; i < 4; i++) {
              checkDeckRefill(room);
              const drawn = room.deck.pop();
              if (drawn) penaltyPlayer.cards.push(drawn);
            }
            room.unoCalled[penaltyPlayer.id] = false;

            room.currentTurn = getNextPlayerIndex(room.currentTurn, room.direction, room.players.length, 2);
            room.lastAction.text += ` and forced ${penaltyPlayer.name} to draw 4 and skip!`;
          } else {
            room.currentTurn = getNextPlayerIndex(room.currentTurn, room.direction, room.players.length);
          }

          checkDeckRefill(room);
          broadcastToRoom(rId);

          // If next is Bot, trigger turn
          triggerBotTurn(rId);
          break;
        }

        case 'draw_card': {
          const rId = clientInfo.roomId;
          if (!rId) return;
          const room = rooms.get(rId);
          if (!room || room.status !== 'playing') return;

          const activePlayer = room.players[room.currentTurn];
          if (activePlayer.id !== playerId) {
            sendError(ws, "It's not your turn!");
            return;
          }

          if (room.hasDrawnThisTurn) {
            sendError(ws, 'You already drew a card this turn.');
            return;
          }

          checkDeckRefill(room);
          const drawn = room.deck.pop();
          if (drawn) {
            activePlayer.cards.push(drawn);
            room.unoCalled[playerId] = false; // reset UNO when drawing

            const topDiscard = room.discardPile[room.discardPile.length - 1];
            const isPlayable = isValidPlay(drawn, topDiscard, room.chosenColor);

            if (isPlayable) {
              // Let player know they can play the drawn card or pass
              room.hasDrawnThisTurn = true;
              room.lastAction = {
                playerId,
                text: `${activePlayer.name} drew a card (playable!)`,
                timestamp: Date.now(),
              };
            } else {
              // Not playable, automatically skip to next player
              room.hasDrawnThisTurn = false;
              room.lastAction = {
                playerId,
                text: `${activePlayer.name} drew a card and passed`,
                timestamp: Date.now(),
              };
              room.currentTurn = getNextPlayerIndex(room.currentTurn, room.direction, room.players.length);
            }
          }

          checkDeckRefill(room);
          broadcastToRoom(rId);

          triggerBotTurn(rId);
          break;
        }

        case 'pass': {
          const rId = clientInfo.roomId;
          if (!rId) return;
          const room = rooms.get(rId);
          if (!room || room.status !== 'playing') return;

          const activePlayer = room.players[room.currentTurn];
          if (activePlayer.id !== playerId) {
            sendError(ws, "It's not your turn!");
            return;
          }

          if (!room.hasDrawnThisTurn) {
            sendError(ws, 'You must draw a card before passing.');
            return;
          }

          room.hasDrawnThisTurn = false;
          room.lastAction = {
            playerId,
            text: `${activePlayer.name} passed turn`,
            timestamp: Date.now(),
          };

          room.currentTurn = getNextPlayerIndex(room.currentTurn, room.direction, room.players.length);

          broadcastToRoom(rId);
          triggerBotTurn(rId);
          break;
        }

        case 'call_uno': {
          const rId = clientInfo.roomId;
          if (!rId) return;
          const room = rooms.get(rId);
          if (!room || room.status !== 'playing') return;

          const player = room.players.find((p) => p.id === playerId);
          if (player && player.cards.length === 1) {
            room.unoCalled[playerId] = true;
            room.unoPenaltyPending = null;
            room.lastAction = {
              playerId,
              text: `📣 ${player.name} called UNO!`,
              timestamp: Date.now(),
            };
            broadcastToRoom(rId);
          }
          break;
        }

        case 'catch_uno': {
          const rId = clientInfo.roomId;
          if (!rId) return;
          const room = rooms.get(rId);
          if (!room || room.status !== 'playing') return;

          const caller = room.players.find((p) => p.id === playerId);
          const targetPlayerId = data.targetPlayerId;
          const target = room.players.find((p) => p.id === targetPlayerId);

          if (room.unoPenaltyPending === targetPlayerId && target && target.cards.length === 1) {
            // Draw 2 penalty cards
            for (let i = 0; i < 2; i++) {
              checkDeckRefill(room);
              const drawn = room.deck.pop();
              if (drawn) target.cards.push(drawn);
            }
            room.unoCalled[targetPlayerId] = false;
            room.unoPenaltyPending = null;

            room.lastAction = {
              playerId,
              text: `🚨 ${caller?.name || 'Someone'} caught ${target.name} forgetting UNO! +2 Penalty Cards!`,
              timestamp: Date.now(),
            };

            checkDeckRefill(room);
            broadcastToRoom(rId);
          }
          break;
        }

        case 'leave': {
          const rId = clientInfo.roomId;
          if (rId) {
            handleLeave(playerId, rId);
            clientInfo.roomId = null;
          }
          break;
        }
      }
    } catch (err) {
      console.error('Error handling websocket message:', err);
    }
  });

  ws.on('close', () => {
    const clientInfo = activeConnections.get(playerId);
    if (clientInfo) {
      if (clientInfo.roomId) {
        handleLeave(playerId, clientInfo.roomId);
      }
      activeConnections.delete(playerId);
    }
  });
});

function handleLeave(pId: string, roomId: string) {
  const room = rooms.get(roomId);
  if (!room) return;

  const playerIndex = room.players.findIndex((p) => p.id === pId);
  if (playerIndex === -1) return;

  const player = room.players[playerIndex];

  if (room.status === 'playing') {
    // If game has started, replace leaving player with a Bot so the remaining players can keep playing!
    player.isBot = true;
    player.name = `${player.name} (Bot)`;
    
    room.lastAction = {
      playerId: 'system',
      text: `🤖 ${player.name} disconnected. Replaced with computer bot.`,
      timestamp: Date.now(),
    };

    broadcastToRoom(roomId);
    
    // Trigger bot if it became their turn
    triggerBotTurn(roomId);
  } else {
    // If still in lobby, remove player entirely
    room.players.splice(playerIndex, 1);
    room.lastAction = {
      playerId: 'system',
      text: `${player.name} left the room.`,
      timestamp: Date.now(),
    };

    // If room is empty, clean it up
    const hasHumans = room.players.some((p) => !p.isBot);
    if (!hasHumans || room.players.length === 0) {
      rooms.delete(roomId);
    } else {
      broadcastToRoom(roomId);
    }
  }
}

// Start full-stack template: Vite middleware setup
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
