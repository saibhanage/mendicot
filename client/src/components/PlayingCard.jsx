import { isRedSuit, suitSymbol } from '../lib/cards'

// A single ivory card face. Extra props (style, className, onClick…) pass through.
export default function PlayingCard({ card, className = '', as = 'div', ...rest }) {
  const Tag = as
  const symbol = suitSymbol(card.suit)
  const tone = isRedSuit(card.suit) ? 'is-red' : 'is-black'
  const isTen = card.value === '10'

  return (
    <Tag
      className={`playing-card ${tone} ${isTen ? 'is-ten' : ''} ${className}`}
      aria-label={`${card.value} of ${card.suit}`}
      {...rest}
    >
      <span className="card-index card-index--top" aria-hidden="true">
        <span className="card-rank">{card.value}</span>
        <span className="card-suit">{symbol}</span>
      </span>
      <span className="card-pip" aria-hidden="true">{symbol}</span>
      <span className="card-index card-index--bottom" aria-hidden="true">
        <span className="card-rank">{card.value}</span>
        <span className="card-suit">{symbol}</span>
      </span>
    </Tag>
  )
}

export function CardBack({ className = '', style }) {
  return <div className={`card-back ${className}`} style={style} aria-hidden="true" />
}
