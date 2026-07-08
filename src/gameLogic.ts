import { Card, CardColor, CardValue, Player, GameState, ClientGameState, ClientPlayer } from './types';

// Helper to generate a unique card ID
function generateId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).substr(2, 9)}`;
}

export function createDeck(): Card[] {
  const deck: Card[] = [];
  const colors: CardColor[] = ['red', 'yellow', 'green', 'blue'];

  colors.forEach((color) => {
    // One '0' card
    deck.push({ id: generateId(`card_${color}_0`), color, value: '0' });

    // Two of each '1'-'9'
    for (let num = 1; num <= 9; num++) {
      const val = num.toString() as CardValue;
      deck.push({ id: generateId(`card_${color}_${val}_a`), color, value: val });
      deck.push({ id: generateId(`card_${color}_${val}_b`), color, value: val });
    }

    // Two of each action cards: skip, reverse, draw2
    const actions: CardValue[] = ['skip', 'reverse', 'draw2'];
    actions.forEach((action) => {
      deck.push({ id: generateId(`card_${color}_${action}_a`), color, value: action });
      deck.push({ id: generateId(`card_${color}_${action}_b`), color, value: action });
    });
  });

  // Four of each wild card
  for (let i = 0; i < 4; i++) {
    deck.push({ id: generateId(`card_wild_wild_${i}`), color: 'wild', value: 'wild' });
    deck.push({ id: generateId(`card_wild_draw4_${i}`), color: 'wild', value: 'draw4' });
  }

  return deck;
}

export function shuffle(deck: Card[]): Card[] {
  const shuffled = [...deck];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

export function getNextPlayerIndex(
  currentIndex: number,
  direction: 'clockwise' | 'counter-clockwise',
  totalPlayers: number,
  offset: number = 1
): number {
  const step = direction === 'clockwise' ? 1 : -1;
  return (currentIndex + step * offset + totalPlayers) % totalPlayers;
}

export function isValidPlay(card: Card, topDiscard: Card, chosenColor: CardColor | null): boolean {
  // Wild cards are always playable
  if (card.color === 'wild') {
    return true;
  }

  const activeColor = topDiscard.color === 'wild' ? chosenColor : topDiscard.color;

  // Colors match
  if (card.color === activeColor) {
    return true;
  }

  // Values match
  if (card.value === topDiscard.value) {
    return true;
  }

  return false;
}

export function getCensoredState(state: GameState, targetPlayerId: string): ClientGameState {
  const players: ClientPlayer[] = state.players.map((p) => {
    const isSelf = p.id === targetPlayerId;
    return {
      id: p.id,
      name: p.name,
      isBot: p.isBot,
      cardCount: p.cards.length,
      cards: isSelf ? p.cards : undefined, // Only self can see their cards
      isReady: p.isReady,
      avatar: p.avatar,
    };
  });

  const topDiscard = state.discardPile[state.discardPile.length - 1] || null;

  return {
    roomId: state.roomId,
    players,
    topDiscardCard: topDiscard,
    currentTurn: state.currentTurn,
    direction: state.direction,
    status: state.status,
    chosenColor: state.chosenColor,
    hasDrawnThisTurn: state.hasDrawnThisTurn,
    unoCalled: state.unoCalled,
    unoPenaltyPending: state.unoPenaltyPending,
    winnerId: state.winnerId,
    lastAction: state.lastAction,
    deckCount: state.deck.length,
    discardPileCount: state.discardPile.length,
    messages: state.messages || [],
    turnStartedAt: state.turnStartedAt || Date.now(),
  };
}

export function getBestBotPlay(bot: Player, topDiscard: Card, chosenColor: CardColor | null): { card: Card; chosenColor?: CardColor } | null {
  const playableCards = bot.cards.filter((card) => isValidPlay(card, topDiscard, chosenColor));
  if (playableCards.length === 0) {
    return null;
  }

  // Find non-wild card first to conserve wild cards
  const nonWild = playableCards.filter((c) => c.color !== 'wild');
  const cardToPlay = nonWild.length > 0 
    ? nonWild[Math.floor(Math.random() * nonWild.length)] 
    : playableCards[Math.floor(Math.random() * playableCards.length)];

  if (cardToPlay.color === 'wild') {
    // Choose the color the bot has the most of
    const colorCounts = bot.cards.reduce((acc, c) => {
      if (c.color !== 'wild') {
        acc[c.color] = (acc[c.color] || 0) + 1;
      }
      return acc;
    }, {} as { [key in CardColor]?: number });

    let bestColor: CardColor = 'red';
    let maxCount = -1;
    const colors: CardColor[] = ['red', 'yellow', 'green', 'blue'];
    colors.forEach((col) => {
      const count = colorCounts[col] || 0;
      if (count > maxCount) {
        maxCount = count;
        bestColor = col;
      }
    });

    return { card: cardToPlay, chosenColor: bestColor };
  }

  return { card: cardToPlay };
}

export function checkDeckRefill(state: GameState): GameState {
  if (state.deck.length <= 4) {
    const topCard = state.discardPile[state.discardPile.length - 1];
    const remainingDiscard = state.discardPile.slice(0, state.discardPile.length - 1);
    const shuffledDiscard = shuffle(remainingDiscard);
    return {
      ...state,
      deck: [...shuffledDiscard, ...state.deck],
      discardPile: [topCard],
    };
  }
  return state;
}

export function joinRoom(state: GameState, playerId: string, name: string, avatar: string): GameState {
  const playerExists = state.players.some((p) => p.id === playerId);
  if (playerExists) return state;

  // If game is active, try to replace a bot
  if (state.status === 'playing') {
    const firstBotIndex = state.players.findIndex((p) => p.isBot);
    if (firstBotIndex !== -1) {
      const updatedPlayers = [...state.players];
      const oldBot = updatedPlayers[firstBotIndex];
      updatedPlayers[firstBotIndex] = {
        ...oldBot,
        id: playerId,
        name: name || `Player ${updatedPlayers.filter(p => !p.isBot).length + 1}`,
        isBot: false,
        avatar,
      };
      return {
        ...state,
        players: updatedPlayers,
        lastAction: {
          playerId,
          text: `🎮 ${updatedPlayers[firstBotIndex].name} took over!`,
          timestamp: Date.now(),
        }
      };
    }
    return state; // Full
  }

  if (state.players.length >= 5) return state; // Full

  const freshName = name ? name.trim() : `Player ${state.players.length + 1}`;
  const newPlayer: Player = {
    id: playerId,
    name: freshName,
    isBot: false,
    cards: [],
    isReady: false,
    avatar,
  };

  return {
    ...state,
    players: [...state.players, newPlayer],
    lastAction: {
      playerId,
      text: `${freshName} joined the lobby!`,
      timestamp: Date.now(),
    }
  };
}

export function readyPlayer(state: GameState, playerId: string): GameState {
  if (state.status !== 'lobby') return state;
  const updatedPlayers = state.players.map((p) => {
    if (p.id === playerId) {
      return { ...p, isReady: !p.isReady };
    }
    return p;
  });
  return {
    ...state,
    players: updatedPlayers,
  };
}

export function startGame(state: GameState): GameState {
  if (state.status !== 'lobby') return state;

  const botsNeeded = 5 - state.players.length;
  const botNames = ['Pixel Bot', 'Byte Bot', 'Turbo Bot', 'Zen Bot', 'Mega Bot', 'Chip Bot', 'Cosmo Bot'];
  const updatedPlayers = [...state.players];

  const AVATARS = [
    '🦊', '🦁', '🐸', '🐨', '🐼', '🐵', '🐱', '🐶', '🐯', '🐰',
    '🐧', '🐦', '🦉', '🦄', '🐝', '🐞', '🐙', '🦖', '🐬', '🐳'
  ];

  for (let i = 0; i < botsNeeded; i++) {
    const usedAvatars = updatedPlayers.map((p) => p.avatar);
    const availableAvatars = AVATARS.filter((a) => !usedAvatars.includes(a));
    const avatar = availableAvatars[Math.floor(Math.random() * availableAvatars.length)] || AVATARS[0];

    updatedPlayers.push({
      id: `bot_${Math.random().toString(36).substr(2, 9)}`,
      name: botNames[i % botNames.length],
      isBot: true,
      cards: [],
      isReady: true,
      avatar,
    });
  }

  let fullDeck = createDeck();
  fullDeck = shuffle(fullDeck);

  const playersWithCards = updatedPlayers.map((player) => {
    const cards: Card[] = [];
    for (let i = 0; i < 7; i++) {
      const card = fullDeck.pop();
      if (card) cards.push(card);
    }
    return { ...player, cards };
  });

  let topCard: Card | undefined;
  const tempDiscard: Card[] = [];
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

  fullDeck = [...tempDiscard, ...fullDeck];
  fullDeck = shuffle(fullDeck);

  if (!topCard) {
    topCard = { id: 'fallback', color: 'red', value: '5' };
  }

  return {
    ...state,
    players: playersWithCards,
    deck: fullDeck,
    discardPile: [topCard],
    currentTurn: 0,
    direction: 'clockwise',
    status: 'playing',
    chosenColor: null,
    hasDrawnThisTurn: false,
    winnerId: null,
    unoCalled: {},
    unoPenaltyPending: null,
    turnStartedAt: Date.now(),
    lastAction: {
      playerId: 'system',
      text: `🔥 The battle starts! Top card: ${topCard.color.toUpperCase()} ${topCard.value.toUpperCase()}`,
      timestamp: Date.now(),
    }
  };
}

export function playCard(state: GameState, playerId: string, cardId: string, chosenColor?: CardColor): GameState {
  if (state.status !== 'playing') return state;

  const activePlayer = state.players[state.currentTurn];
  if (activePlayer.id !== playerId) return state;

  const cardIndex = activePlayer.cards.findIndex((c) => c.id === cardId);
  if (cardIndex === -1) return state;

  const card = activePlayer.cards[cardIndex];
  const topDiscard = state.discardPile[state.discardPile.length - 1];

  if (!isValidPlay(card, topDiscard, state.chosenColor)) return state;

  const updatedPlayers = state.players.map((p, idx) => {
    if (idx === state.currentTurn) {
      const updatedCards = p.cards.filter((c) => c.id !== cardId);
      return { ...p, cards: updatedCards };
    }
    return p;
  });

  const updatedPlayer = updatedPlayers[state.currentTurn];

  let nextState = {
    ...state,
    players: updatedPlayers,
    discardPile: [...state.discardPile, card],
    chosenColor: chosenColor || null,
    hasDrawnThisTurn: false,
  };

  let actionText = `played a ${card.color.toUpperCase()} ${card.value.toUpperCase()}`;
  if (card.color === 'wild') {
    actionText = `played WILD (chosen color: ${chosenColor?.toUpperCase()})`;
  }

  nextState.lastAction = {
    playerId,
    text: `${activePlayer.name} ${actionText}`,
    timestamp: Date.now(),
  };

  if (updatedPlayer.cards.length === 1) {
    if (!nextState.unoCalled[playerId]) {
      nextState.unoPenaltyPending = playerId;
    }
  }

  if (updatedPlayer.cards.length === 0) {
    nextState.status = 'gameover';
    nextState.winnerId = playerId;
    nextState.lastAction = {
      playerId,
      text: `👑 ${activePlayer.name} WON the match!`,
      timestamp: Date.now(),
    };
    return nextState;
  }

  if (card.value === 'skip') {
    nextState.currentTurn = getNextPlayerIndex(nextState.currentTurn, nextState.direction, nextState.players.length, 2);
    const skipped = nextState.players[getNextPlayerIndex(nextState.currentTurn, nextState.direction, nextState.players.length, -1)];
    nextState.lastAction.text += ` skipping ${skipped.name}!`;
  } else if (card.value === 'reverse') {
    if (nextState.players.length === 2) {
      nextState.currentTurn = getNextPlayerIndex(nextState.currentTurn, nextState.direction, nextState.players.length, 2);
    } else {
      nextState.direction = nextState.direction === 'clockwise' ? 'counter-clockwise' : 'clockwise';
      nextState.currentTurn = getNextPlayerIndex(nextState.currentTurn, nextState.direction, nextState.players.length);
    }
    nextState.lastAction.text += ` (direction reversed!)`;
  } else if (card.value === 'draw2') {
    const nextIdx = getNextPlayerIndex(nextState.currentTurn, nextState.direction, nextState.players.length);
    const penaltyPlayer = nextState.players[nextIdx];

    nextState = checkDeckRefill(nextState);
    const updatedPenaltyCards = [...penaltyPlayer.cards];
    for (let i = 0; i < 2; i++) {
      const drawn = nextState.deck.pop();
      if (drawn) updatedPenaltyCards.push(drawn);
    }

    nextState.players = nextState.players.map((p, idx) => {
      if (idx === nextIdx) {
        return { ...p, cards: updatedPenaltyCards };
      }
      return p;
    });

    nextState.unoCalled[penaltyPlayer.id] = false;
    nextState.currentTurn = getNextPlayerIndex(nextState.currentTurn, nextState.direction, nextState.players.length, 2);
    nextState.lastAction.text += ` forcing ${penaltyPlayer.name} to draw 2 and skip!`;
  } else if (card.value === 'draw4') {
    const nextIdx = getNextPlayerIndex(nextState.currentTurn, nextState.direction, nextState.players.length);
    const penaltyPlayer = nextState.players[nextIdx];

    nextState = checkDeckRefill(nextState);
    const updatedPenaltyCards = [...penaltyPlayer.cards];
    for (let i = 0; i < 4; i++) {
      const drawn = nextState.deck.pop();
      if (drawn) updatedPenaltyCards.push(drawn);
    }

    nextState.players = nextState.players.map((p, idx) => {
      if (idx === nextIdx) {
        return { ...p, cards: updatedPenaltyCards };
      }
      return p;
    });

    nextState.unoCalled[penaltyPlayer.id] = false;
    nextState.currentTurn = getNextPlayerIndex(nextState.currentTurn, nextState.direction, nextState.players.length, 2);
    nextState.lastAction.text += ` and forced ${penaltyPlayer.name} to draw 4 and skip!`;
  } else {
    nextState.currentTurn = getNextPlayerIndex(nextState.currentTurn, nextState.direction, nextState.players.length);
  }

  nextState.turnStartedAt = Date.now();
  return checkDeckRefill(nextState);
}

export function drawCard(state: GameState, playerId: string): GameState {
  if (state.status !== 'playing') return state;

  const activePlayer = state.players[state.currentTurn];
  if (activePlayer.id !== playerId) return state;
  if (state.hasDrawnThisTurn) return state;

  let nextState = checkDeckRefill(state);
  const drawn = nextState.deck.pop();
  if (!drawn) return nextState;

  const updatedPlayers = nextState.players.map((p, idx) => {
    if (idx === nextState.currentTurn) {
      return { ...p, cards: [...p.cards, drawn] };
    }
    return p;
  });

  nextState.players = updatedPlayers;
  nextState.unoCalled[playerId] = false;

  const topDiscard = nextState.discardPile[nextState.discardPile.length - 1];
  const isPlayable = isValidPlay(drawn, topDiscard, nextState.chosenColor);

  if (isPlayable) {
    nextState.hasDrawnThisTurn = true;
    nextState.lastAction = {
      playerId,
      text: `${activePlayer.name} drew a card (playable!)`,
      timestamp: Date.now(),
    };
  } else {
    nextState.hasDrawnThisTurn = false;
    nextState.lastAction = {
      playerId,
      text: `${activePlayer.name} drew a card and passed`,
      timestamp: Date.now(),
    };
    nextState.currentTurn = getNextPlayerIndex(nextState.currentTurn, nextState.direction, nextState.players.length);
    nextState.turnStartedAt = Date.now();
  }

  return checkDeckRefill(nextState);
}

export function passTurn(state: GameState, playerId: string): GameState {
  if (state.status !== 'playing') return state;

  const activePlayer = state.players[state.currentTurn];
  if (activePlayer.id !== playerId) return state;
  if (!state.hasDrawnThisTurn) return state;

  return {
    ...state,
    hasDrawnThisTurn: false,
    lastAction: {
      playerId,
      text: `${activePlayer.name} passed turn`,
      timestamp: Date.now(),
    },
    currentTurn: getNextPlayerIndex(state.currentTurn, state.direction, state.players.length),
    turnStartedAt: Date.now(),
  };
}

export function forceTimeoutAction(state: GameState, playerId: string): GameState {
  if (state.status !== 'playing') return state;
  const activePlayer = state.players[state.currentTurn];
  if (activePlayer.id !== playerId) return state;

  let nextState = { ...state };
  if (!nextState.hasDrawnThisTurn) {
    nextState = drawCard(nextState, playerId);
  }
  
  const newActivePlayer = nextState.players[nextState.currentTurn];
  if (newActivePlayer && newActivePlayer.id === playerId) {
    nextState.hasDrawnThisTurn = true;
    nextState = passTurn(nextState, playerId);
  }

  nextState.lastAction = {
    playerId: 'system',
    text: `⏰ ${activePlayer.name}'s turn timed out! Drawn & passed.`,
    timestamp: Date.now(),
  };

  nextState.turnStartedAt = Date.now();
  return nextState;
}

export function callUno(state: GameState, playerId: string): GameState {
  if (state.status !== 'playing') return state;

  const player = state.players.find((p) => p.id === playerId);
  if (player && player.cards.length === 1) {
    return {
      ...state,
      unoCalled: { ...state.unoCalled, [playerId]: true },
      unoPenaltyPending: null,
      lastAction: {
        playerId,
        text: `📣 ${player.name} called UNO!`,
        timestamp: Date.now(),
      }
    };
  }
  return state;
}

export function catchUno(state: GameState, playerId: string, targetPlayerId: string): GameState {
  if (state.status !== 'playing') return state;

  const caller = state.players.find((p) => p.id === playerId);
  const target = state.players.find((p) => p.id === targetPlayerId);

  if (state.unoPenaltyPending === targetPlayerId && target && target.cards.length === 1) {
    let nextState = checkDeckRefill(state);
    const updatedCards = [...target.cards];
    for (let i = 0; i < 2; i++) {
      const drawn = nextState.deck.pop();
      if (drawn) updatedCards.push(drawn);
    }

    nextState.players = nextState.players.map((p) => {
      if (p.id === targetPlayerId) {
        return { ...p, cards: updatedCards };
      }
      return p;
    });

    nextState.unoCalled = { ...nextState.unoCalled, [targetPlayerId]: false };
    nextState.unoPenaltyPending = null;
    nextState.lastAction = {
      playerId,
      text: `🚨 ${caller?.name || 'Someone'} caught ${target.name} forgetting UNO! +2 Penalty Cards!`,
      timestamp: Date.now(),
    };

    return checkDeckRefill(nextState);
  }
  return state;
}

export function leaveRoom(state: GameState, playerId: string): GameState | null {
  const playerIndex = state.players.findIndex((p) => p.id === playerId);
  if (playerIndex === -1) return state;

  const player = state.players[playerIndex];

  if (state.status === 'playing') {
    const updatedPlayers = state.players.map((p, idx) => {
      if (idx === playerIndex) {
        return {
          ...p,
          isBot: true,
          name: `${p.name} (Bot)`,
        };
      }
      return p;
    });

    return {
      ...state,
      players: updatedPlayers,
      lastAction: {
        playerId: 'system',
        text: `🤖 ${player.name} disconnected. Replaced with computer bot.`,
        timestamp: Date.now(),
      }
    };
  } else {
    const updatedPlayers = state.players.filter((p) => p.id !== playerId);
    if (updatedPlayers.length === 0 || !updatedPlayers.some((p) => !p.isBot)) {
      return null;
    }

    return {
      ...state,
      players: updatedPlayers,
      lastAction: {
        playerId: 'system',
        text: `${player.name} left the room.`,
        timestamp: Date.now(),
      }
    };
  }
}

export function executeBotTurn(state: GameState): GameState {
  if (state.status !== 'playing') return state;

  const bot = state.players[state.currentTurn];
  if (!bot || !bot.isBot) return state;

  const topCard = state.discardPile[state.discardPile.length - 1];
  const botPlay = getBestBotPlay(bot, topCard, state.chosenColor);

  let nextState = { ...state };

  if (botPlay) {
    const { card, chosenColor } = botPlay;
    nextState = playCard(nextState, bot.id, card.id, chosenColor);
    
    // Add funny bot comments for special action cards
    if (['skip', 'reverse', 'draw2', 'draw4'].includes(card.value) && Math.random() < 0.45) {
      nextState = sendChatMessage(nextState, bot.name, getRandomQuote(card.value));
    }

    if (bot.cards.length === 2 && nextState.unoPenaltyPending === bot.id) {
      const callsUno = Math.random() < 0.92;
      if (callsUno) {
        nextState.unoCalled = { ...nextState.unoCalled, [bot.id]: true };
        nextState.unoPenaltyPending = null;
        nextState.lastAction = {
          playerId: bot.id,
          text: `📣 ${bot.name} called UNO!`,
          timestamp: Date.now(),
        };
        if (Math.random() < 0.75) {
          nextState = sendChatMessage(nextState, bot.name, getRandomQuote('uno'));
        }
      }
    }
  } else {
    nextState = checkDeckRefill(nextState);
    const drawnCard = nextState.deck.pop();
    if (drawnCard) {
      const updatedPlayers = nextState.players.map((p) => {
        if (p.id === bot.id) {
          return { ...p, cards: [...p.cards, drawnCard] };
        }
        return p;
      });
      nextState.players = updatedPlayers;
      nextState.unoCalled = { ...nextState.unoCalled, [bot.id]: false };

      const isPlayable = isValidPlay(drawnCard, topCard, nextState.chosenColor);
      if (isPlayable) {
        let botChosenColor: CardColor | undefined;
        if (drawnCard.color === 'wild') {
          const counts = bot.cards.reduce((acc, c) => {
            if (c.color !== 'wild') acc[c.color] = (acc[c.color] || 0) + 1;
            return acc;
          }, {} as { [key in CardColor]?: number });
          botChosenColor = (['red', 'yellow', 'green', 'blue'] as CardColor[]).reduce((a, b) => (counts[a] || 0) > (counts[b] || 0) ? a : b);
        }
        nextState = playCard(nextState, bot.id, drawnCard.id, botChosenColor);

        let actionText = `drew & played a ${drawnCard.color.toUpperCase()} ${drawnCard.value.toUpperCase()}`;
        if (drawnCard.color === 'wild') {
          actionText = `drew & played WILD (chosen color: ${botChosenColor?.toUpperCase()})`;
        }
        nextState.lastAction = {
          playerId: bot.id,
          text: `${bot.name} ${actionText}`,
          timestamp: Date.now(),
        };

        if (bot.cards.length === 1 && nextState.unoPenaltyPending === bot.id) {
          const callsUno = Math.random() < 0.92;
          if (callsUno) {
            nextState.unoCalled = { ...nextState.unoCalled, [bot.id]: true };
            nextState.unoPenaltyPending = null;
            nextState.lastAction = {
              playerId: bot.id,
              text: `📣 ${bot.name} called UNO!`,
              timestamp: Date.now(),
            };
            if (Math.random() < 0.75) {
              nextState = sendChatMessage(nextState, bot.name, getRandomQuote('uno'));
            }
          }
        }
      } else {
        nextState.lastAction = {
          playerId: bot.id,
          text: `${bot.name} drew a card and passed`,
          timestamp: Date.now(),
        };
        nextState.currentTurn = getNextPlayerIndex(nextState.currentTurn, nextState.direction, nextState.players.length);
        if (Math.random() < 0.4) {
          nextState = sendChatMessage(nextState, bot.name, getRandomQuote('draw'));
        }
      }
    }
  }

  nextState.hasDrawnThisTurn = false;
  return checkDeckRefill(nextState);
}

const BOT_QUOTES: { [key: string]: string[] } = {
  skip: [
    "Skipping your turn! 🛑",
    "Hold on a second! 🤭",
    "No playing for you! 🚫",
    "Better luck next round! 👋"
  ],
  reverse: [
    "Reverse! 🔄",
    "Let's change direction! ⏪",
    "Going back now! 🔁",
    "Time to switch paths! ↩️"
  ],
  draw2: [
    "Here's 2 cards for you! 🃏",
    "Enjoy the +2! 😈",
    "Double trouble! ⚡",
    "Get ready to draw 2! 🎁"
  ],
  draw4: [
    "Take 4! Ultimate Wild power! 💥",
    "Mwahaha! Feel the +4! 😈🔥",
    "Sorry not sorry! +4 cards! 😎",
    "Let's spice things up with a +4! 🌶️"
  ],
  draw: [
    "No matching cards, I had to draw... 😢",
    "Bummer, time to draw. 🙄",
    "Gotta draw a card. 🃏",
    "Hoping for a good draw! 🤞"
  ],
  uno: [
    "Only one card left! UNO! 👑",
    "Almost there, calling UNO! 🚀",
    "Watch out, UNO! 🃏✨",
    "Victory is near! UNO! 🎉"
  ]
};

function getRandomQuote(key: string): string {
  const list = BOT_QUOTES[key];
  if (!list) return "";
  return list[Math.floor(Math.random() * list.length)];
}

export function sendChatMessage(state: GameState, senderName: string, text: string): GameState {
  const currentMessages = state.messages || [];
  const newMessage = {
    id: `msg_${Math.random().toString(36).substring(2, 11)}`,
    senderName,
    text,
    timestamp: Date.now(),
  };
  return {
    ...state,
    messages: [...currentMessages, newMessage].slice(-25),
  };
}

