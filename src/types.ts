export type CardColor = 'red' | 'yellow' | 'green' | 'blue' | 'wild';
export type CardValue = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'skip' | 'reverse' | 'draw2' | 'wild' | 'draw4';

export interface Card {
  id: string;
  color: CardColor;
  value: CardValue;
}

export interface Player {
  id: string;
  name: string;
  isBot: boolean;
  cards: Card[];
  isReady: boolean;
  avatar: string;
}

// Censors card details for other players to prevent cheating in multiplayer
export interface ClientPlayer {
  id: string;
  name: string;
  isBot: boolean;
  cardCount: number;
  cards?: Card[]; // Only populated for the self player
  isReady: boolean;
  avatar: string;
}

export interface GameState {
  roomId: string;
  players: Player[];
  deck: Card[];
  discardPile: Card[];
  currentTurn: number; // Index of players array
  direction: 'clockwise' | 'counter-clockwise';
  status: 'lobby' | 'playing' | 'gameover';
  chosenColor: CardColor | null; // Color chosen for Wild / Wild Draw 4
  hasDrawnThisTurn: boolean;
  unoCalled: { [playerId: string]: boolean };
  unoPenaltyPending: string | null; // Player who has 1 card but hasn't called UNO
  winnerId: string | null;
  lastAction: { playerId: string; text: string; timestamp: number } | null;
  messages?: { id: string; senderName: string; text: string; timestamp: number }[];
  turnStartedAt?: number; // Timestamp when current turn started
}

export interface ClientGameState {
  roomId: string;
  players: ClientPlayer[];
  topDiscardCard: Card | null;
  currentTurn: number;
  direction: 'clockwise' | 'counter-clockwise';
  status: 'lobby' | 'playing' | 'gameover';
  chosenColor: CardColor | null;
  hasDrawnThisTurn: boolean;
  unoCalled: { [playerId: string]: boolean };
  unoPenaltyPending: string | null;
  winnerId: string | null;
  lastAction: { playerId: string; text: string; timestamp: number } | null;
  deckCount: number;
  discardPileCount: number;
  messages?: { id: string; senderName: string; text: string; timestamp: number }[];
  turnStartedAt?: number; // Timestamp when current turn started
}

export type GameEvent =
  | { type: 'join'; roomId: string; name: string }
  | { type: 'ready' }
  | { type: 'start_game' }
  | { type: 'play_card'; cardId: string; chosenColor?: CardColor }
  | { type: 'draw_card' }
  | { type: 'pass' }
  | { type: 'call_uno' }
  | { type: 'catch_uno'; targetPlayerId: string }
  | { type: 'leave' };

export type ServerMessage =
  | { type: 'welcome'; playerId: string }
  | { type: 'state_update'; state: ClientGameState; selfId: string }
  | { type: 'error'; message: string };
