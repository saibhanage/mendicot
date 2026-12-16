// Shared card helpers for the client UI.

export const SUIT_SYMBOLS = { Hearts: '♥', Diamonds: '♦', Clubs: '♣', Spades: '♠' }

export const suitSymbol = (suit) => SUIT_SYMBOLS[suit] || ''
export const isRedSuit = (suit) => suit === 'Hearts' || suit === 'Diamonds'

const FACE_RANKS = { J: 11, Q: 12, K: 13, A: 14 }
export const rankValue = (value) => FACE_RANKS[value] ?? parseInt(value, 10)

export const cardKey = (card) => `${card.suit}-${card.value}`
export const sameCard = (a, b) => a.suit === b.suit && a.value === b.value

// Alternate colours so neighbouring suits are easy to tell apart in the fan.
const SUIT_ORDER = { Spades: 0, Hearts: 1, Clubs: 2, Diamonds: 3 }
export const sortHand = (hand) =>
  [...hand].sort((a, b) => SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit] || rankValue(a.value) - rankValue(b.value))

// Can this card be played right now? (Must follow the lead suit if you have it.)
export const isLegalPlay = (card, hand, tableCards) => {
  if (tableCards.length === 0) return true
  const leadSuit = tableCards[0].suit
  if (card.suit === leadSuit) return true
  return !hand.some((c) => c.suit === leadSuit)
}

// Mirrors server/gameLogic.js evaluateTrick so the UI can highlight the winner.
export const trickWinnerId = (tableCards, trumpSuit) => {
  if (!tableCards.length) return null
  const leadSuit = tableCards[0].suit
  let winning = tableCards[0]
  let highest = rankValue(winning.value)
  let trumpPlayed = winning.suit === trumpSuit
  for (const card of tableCards.slice(1)) {
    const val = rankValue(card.value)
    if (trumpPlayed) {
      if (card.suit === trumpSuit && val > highest) { highest = val; winning = card }
    } else if (card.suit === trumpSuit) {
      trumpPlayed = true; highest = val; winning = card
    } else if (card.suit === leadSuit && val > highest) {
      highest = val; winning = card
    }
  }
  return winning.playerId
}
