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
