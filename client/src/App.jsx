import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { io } from 'socket.io-client'
import PlayingCard, { CardBack } from './components/PlayingCard'
import { FeltMedallion, RailStuds } from './components/TableDecor'
import { pointOnRail, useTableBox } from './lib/table'
import {
  cardKey, isLegalPlay, isRedSuit, rankValue, sameCard, sortHand, suitSymbol, trickWinnerId,
} from './lib/cards'
import './App.css'

const SOCKET_URL = import.meta.env.VITE_SERVER_URL || 'http://localhost:3001';
const socket = io(SOCKET_URL);

// Read connection state straight from the socket so an early 'connect' is never missed.
const subscribeConnection = (onChange) => {
  socket.on('connect', onChange)
  socket.on('disconnect', onChange)
  return () => { socket.off('connect', onChange); socket.off('disconnect', onChange) }
}
const getConnected = () => socket.connected

const COLLECT_MS = 750
const TRUMP_REVEAL_MS = 1900
const TOAST_MS = 2800
const TRICK_WIN_MS = 1800
const HERO_TENS = ['Spades', 'Hearts', 'Clubs', 'Diamonds'].map(suit => ({ suit, value: '10' }))

// A small, stable tilt per card so the trick looks tossed rather than placed.
const tiltFor = (card) => ((rankValue(card.value) * 7 + card.suit.length * 5) % 15) - 7

// Copy text, falling back to a hidden textarea where the Clipboard API is unavailable
// (it only works on https or localhost, so e.g. testing over the local network needs this).
const copyText = async (text) => {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch { /* fall through to the legacy method */ }
  const area = document.createElement('textarea')
  area.value = text
  area.setAttribute('readonly', '')
  area.style.position = 'fixed'
  area.style.opacity = '0'
  document.body.appendChild(area)
  area.select()
  let ok = false
  try { ok = document.execCommand('copy') } catch { ok = false }
  area.remove()
  return ok
}

const initials = (name = '') =>
  name.trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() || '').join('') || '?'

function App() {
  const isConnected = useSyncExternalStore(subscribeConnection, getConnected)
  const [view, setView] = useState('landing')
  const [nickname, setNickname] = useState('')
  const [roomCode, setRoomCode] = useState('')

  const [playersList, setPlayersList] = useState([])
  const [hand, setHand] = useState([])
  const [tableCards, setTableCards] = useState([])
  const [currentTurnId, setCurrentTurnId] = useState('')
  const [scores, setScores] = useState({ A: 0, B: 0 })
  const [trumpSuit, setTrumpSuit] = useState(null)
  const [roundMessage, setRoundMessage] = useState('')
  const [hostId, setHostId] = useState('')
  const [lastTrick, setLastTrick] = useState([])
  const [showLastTrick, setShowLastTrick] = useState(false)

  // Presentation-only state
  const [dealId, setDealId] = useState(0)
  const [collecting, setCollecting] = useState(null) // { cards, winnerId, id }
  const [trumpReveal, setTrumpReveal] = useState(null) // { suit, id }
  const [toasts, setToasts] = useState([])
  const [trickWin, setTrickWin] = useState(null) // { winnerId, tens, id } for the seat pop-up

  // Refs let socket handlers compare against the previous value without re-subscribing.
  const [tableEl, setTableEl] = useState(null)
  const tableBox = useTableBox(tableEl)
  const tableRef = useRef([])
  const playersRef = useRef([])
  const trumpRef = useRef(null)
  const winnerRef = useRef(null)

  const showToast = useCallback((text) => {
    const id = Date.now() + Math.random()
    setToasts(t => [...t.slice(-2), { id, text }])
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), TOAST_MS)
  }, [])

  useEffect(() => {
    const timers = new Set()
    const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn() }, ms); timers.add(t) }

    socket.on('updatePlayers', (players) => { playersRef.current = players; setPlayersList(players) })
    socket.on('receiveCards', (cards) => { setHand(cards); setDealId(d => d + 1) })
    socket.on('turnUpdate', setCurrentTurnId)
    socket.on('scoreUpdate', setScores)
    socket.on('updateHost', setHostId)
    socket.on('lastTrickUpdate', setLastTrick)
    socket.on('errorMsg', showToast)

    socket.on('updateTable', (cards) => {
      const prev = tableRef.current
      const playerCount = playersRef.current.length
      if (cards.length > 0 && cards.length === playerCount) {
        winnerRef.current = trickWinnerId(cards, trumpRef.current)
      }
      // A full trick was just cleared: sweep it towards whoever won it.
      if (cards.length === 0 && prev.length > 0 && prev.length === playerCount) {
        const id = Date.now()
        setCollecting({ cards: prev, winnerId: winnerRef.current, id })
        later(() => setCollecting(c => (c?.id === id ? null : c)), COLLECT_MS)
        setTrickWin({ winnerId: winnerRef.current, tens: prev.filter(c => c.value === '10').length, id })
        later(() => setTrickWin(w => (w?.id === id ? null : w)), TRICK_WIN_MS)
      }
      tableRef.current = cards
      setTableCards(cards)
    })

    socket.on('trumpUpdate', (suit) => {
      if (suit && !trumpRef.current) {
        const id = Date.now()
        setTrumpReveal({ suit, id })
        later(() => setTrumpReveal(r => (r?.id === id ? null : r)), TRUMP_REVEAL_MS)
      }
      trumpRef.current = suit
      setTrumpSuit(suit)
    })

    socket.on('roundOver', (msg) => {
      setRoundMessage(msg)
      later(() => setRoundMessage(''), 5000)
    })

    socket.on('audioEffect', (effectName) => {
      if (effectName === 'trump' || effectName === 'mendicot') {
        new Audio('/trump.mp3').play().catch(e => console.log('Audio play failed:', e))
      }
    })

    return () => {
      timers.forEach(clearTimeout)
      ;['updatePlayers', 'receiveCards', 'updateTable', 'turnUpdate',
        'scoreUpdate', 'trumpUpdate', 'errorMsg', 'roundOver', 'updateHost', 'audioEffect',
        'lastTrickUpdate'].forEach(evt => socket.off(evt))
    }
  }, [showToast])

  const handleCreateGame = (e) => {
    e.preventDefault()
    if (!nickname.trim()) return showToast('Enter a nickname to start a table.')
    const newCode = Math.random().toString(36).substring(2, 8).toUpperCase()
    setRoomCode(newCode)
    socket.emit('joinRoom', { roomCode: newCode, nickname: nickname.trim() })
    setView('table')
  }

  const handleJoinGame = (e) => {
    e.preventDefault()
    if (!nickname.trim() || !roomCode.trim()) return showToast('Enter your nickname and the room code.')
    socket.emit('joinRoom', { roomCode: roomCode.trim(), nickname: nickname.trim() })
    setView('table')
  }

  const copyRoomCode = async () => {
    const ok = await copyText(roomCode)
    showToast(ok ? `Copied ${roomCode}. Send it to your friends.` : `Couldn't copy. Your room code is ${roomCode}.`)
  }

  const joinTeam = (teamName) => socket.emit('joinTeam', { roomCode, team: teamName })
  const startGame = () => socket.emit('startGame', roomCode)

  const isMyTurn = currentTurnId === socket.id

  const playCard = (cardToPlay) => {
    if (!isMyTurn) return showToast("It's not your turn yet.")
    if (!isLegalPlay(cardToPlay, hand, tableCards)) {
      return showToast(`You have ${tableCards[0].suit.toLowerCase()}, so you must follow suit.`)
    }
    setHand(hand.filter(c => !sameCard(c, cardToPlay)))
    socket.emit('playCard', { roomCode, card: cardToPlay })
  }

  // --- Seating: interleave teams, then rotate so you always sit at the bottom ---
  const teamA = playersList.filter(p => p.team === 'A')
  const teamB = playersList.filter(p => p.team === 'B')
  const seatedPlayers = []
  for (let i = 0; i < Math.max(teamA.length, teamB.length); i++) {
    if (teamA[i]) seatedPlayers.push(teamA[i])
    if (teamB[i]) seatedPlayers.push(teamB[i])
  }
  seatedPlayers.push(...playersList.filter(p => !p.team))

  const myIndex = Math.max(0, seatedPlayers.findIndex(p => p.id === socket.id))
  const total = seatedPlayers.length || 1
  const seatVector = {}
  seatedPlayers.forEach((p, i) => {
    const angle = Math.PI / 2 + (((i - myIndex + total) % total) / total) * 2 * Math.PI
    seatVector[p.id] = { x: Math.cos(angle), y: Math.sin(angle) }
  })
  const vectorStyle = (id) => {
    const v = seatVector[id] || { x: 0, y: 1 }
    return { '--cx': v.x.toFixed(3), '--cy': v.y.toFixed(3) }
  }

  // Card counts: everyone holds the same number, minus one if they've played into this trick.
  const playedThisTrick = new Set(tableCards.map(c => c.playerId))
  const baseCount = hand.length + (playedThisTrick.has(socket.id) ? 1 : 0)
  const cardsLeft = (id) => Math.max(0, baseCount - (playedThisTrick.has(id) ? 1 : 0))
  const turnVector = seatVector[currentTurnId]

  const nameOf = (id) => playersList.find(p => p.id === id)?.name || 'Someone'
  const currentTurnName = nameOf(currentTurnId)
  const inGame = hand.length > 0 || tableCards.length > 0
  const trickComplete = tableCards.length > 0 && tableCards.length === playersList.length
  const winnerId = trickComplete ? trickWinnerId(tableCards, trumpSuit) : null
  const sortedHand = sortHand(hand)
  const tensA = scores?.A || 0
  const tensB = scores?.B || 0
  const roundTone = /Team A/.test(roundMessage) ? 'team-a' : /Team B/.test(roundMessage) ? 'team-b' : 'tie'

  const renderTeamName = (players) => players.map(p => p.name).join(', ') || 'No players yet'

  return (
    <div className={`app-container view-${view}`}>
      <header className="status-bar">
        <button className="wordmark wordmark--small" onClick={() => view !== 'table' && setView('landing')} disabled={view === 'table'}>
          Mendicot
        </button>
        {view === 'table' && roomCode && <span className="status-room">Room <strong>{roomCode}</strong></span>}
        <span className={`status-conn ${isConnected ? 'is-on' : 'is-off'}`}>
          <span className="status-dot" aria-hidden="true" />
          {isConnected ? 'Connected' : 'Offline'}
        </span>
      </header>

      {view === 'landing' && (
        <main className="landing">
          <div className="hero-fan" aria-hidden="true">
            {HERO_TENS.map((card, i) => (
              <PlayingCard key={card.suit} card={card} className="hero-card" style={{ '--i': i, '--rot': `${(i - 1.5) * 12}deg` }} />
            ))}
          </div>
          <h1 className="wordmark wordmark--hero">Mendicot</h1>
          <p className="landing-tagline">Capture the tens with your partner. Play with friends in the browser, no download needed.</p>
          <div className="landing-actions">
            <button className="btn btn-brass" onClick={() => setView('create')}>Start a table</button>
            <button className="btn btn-ghost" onClick={() => setView('join')}>Join with a code</button>
          </div>
        </main>
      )}

      {(view === 'create' || view === 'join') && (
        <main className="landing">
          <form className="entry-panel" onSubmit={view === 'create' ? handleCreateGame : handleJoinGame}>
            <h2 className="entry-title">{view === 'create' ? 'Start a table' : 'Join a table'}</h2>
            <p className="entry-hint">
              {view === 'create'
                ? "You'll get a room code to share. Mendicot needs 4, 6, 8, 10 or 12 players."
                : 'Ask the host for their six-letter room code.'}
            </p>
            <label className="field">
              <span className="field-label">Your nickname</span>
              <input className="field-input" autoFocus maxLength={16} value={nickname} onChange={(e) => setNickname(e.target.value)} />
            </label>
            {view === 'join' && (
              <label className="field">
                <span className="field-label">Room code</span>
                <input className="field-input field-input--code" maxLength={6} value={roomCode} onChange={(e) => setRoomCode(e.target.value.toUpperCase())} />
              </label>
            )}
            <button type="submit" className="btn btn-brass">{view === 'create' ? 'Create table' : 'Join table'}</button>
            <button type="button" className="btn-link" onClick={() => setView('landing')}>Back</button>
          </form>
        </main>
      )}

      {view === 'table' && (
        <main className="table-view">
          {inGame && (
            <div className="hud">
              <div className="hud-team team-a">
                <span className="hud-team-name">Team A</span>
                <span className="hud-team-players">{renderTeamName(teamA)}</span>
                <span key={`a-${tensA}`} className="hud-score">{tensA}<small> {tensA === 1 ? 'ten' : 'tens'}</small></span>
              </div>

              <div className="hud-center">
                <div className={`trump-medallion ${trumpSuit ? (isRedSuit(trumpSuit) ? 'is-red' : 'is-black') : 'is-empty'}`}
                  title={trumpSuit ? `Trump: ${trumpSuit}` : 'Trump not chosen yet'}>
                  <span className="trump-suit">{trumpSuit ? suitSymbol(trumpSuit) : '?'}</span>
                  <span className="trump-label">{trumpSuit ? `${trumpSuit} are trump` : 'No trump yet'}</span>
                </div>
              <div className="tens-tracker" aria-label={`Tens captured: Team A ${tensA}, Team B ${tensB}`}>
                {[0, 1, 2, 3].map(i => {
                  const owner = i < tensA ? 'team-a' : i >= 4 - tensB ? 'team-b' : ''
                  return <span key={i} className={`ten-slot ${owner}`}>10</span>
                })}
              </div>
              </div>

              <div className="hud-team team-b">
                <span className="hud-team-name">Team B</span>
                <span className="hud-team-players">{renderTeamName(teamB)}</span>
                <span key={`b-${tensB}`} className="hud-score">{tensB}<small> {tensB === 1 ? 'ten' : 'tens'}</small></span>
              </div>
            </div>
          )}

          <div className="table-stage">
            <div ref={setTableEl} className={`poker-table ${trickComplete ? 'trick-done' : ''} ${!inGame ? 'is-lobby' : ''}`} style={{ '--players': total }}>
              <div className="felt" aria-hidden="true">
                <FeltMedallion />
                {inGame && turnVector && (
                  <div className="turn-light" style={{ left: `${50 + 42 * turnVector.x}%`, top: `${50 + 42 * turnVector.y}%` }} />
                )}
              </div>
              <RailStuds box={tableBox} />

              {/* Cards on the table fly in from the seat of whoever played them */}
              <div className="trick-area">
                {tableCards.map((card, i) => (
                  <PlayingCard
                    key={`${card.playerId}-${cardKey(card)}`}
                    card={card}
                    className={`trick-card ${i === 0 ? 'is-lead' : ''} ${card.playerId === winnerId ? 'is-winning' : ''}`}
                    style={{ ...vectorStyle(card.playerId), '--rot': `${tiltFor(card)}deg` }}
                  />
                ))}
                {collecting && (() => {
                  const w = seatVector[collecting.winnerId] || { x: 0, y: 1 }
                  return collecting.cards.map(card => (
                    <PlayingCard
                      key={`c-${collecting.id}-${cardKey(card)}`}
                      card={card}
                      className="trick-card is-collecting"
                      style={{ ...vectorStyle(card.playerId), '--rot': `${tiltFor(card)}deg`, '--wx': w.x, '--wy': w.y }}
                    />
                  ))
                })()}
              </div>

              {trumpReveal && (
                <div key={trumpReveal.id} className={`trump-reveal ${isRedSuit(trumpReveal.suit) ? 'is-red' : 'is-black'}`} role="status">
                  <span className="trump-reveal-suit">{suitSymbol(trumpReveal.suit)}</span>
                  <span className="trump-reveal-text">{trumpReveal.suit} are trump</span>
                </div>
              )}

              {seatedPlayers.map((player) => {
                const v = seatVector[player.id]
                const spot = pointOnRail(tableBox, v.x, v.y)
                const seatPos = spot
                  ? { left: `calc(50% + ${spot.x.toFixed(1)}px)`, top: `calc(50% + ${spot.y.toFixed(1)}px)` }
                  : { left: `${50 + 50 * v.x}%`, top: `${50 + 50 * v.y}%` }
                const isTurn = player.id === currentTurnId && inGame
                const isMe = player.id === socket.id
                const teamClass = player.team === 'A' ? 'team-a' : player.team === 'B' ? 'team-b' : 'team-none'
                const count = cardsLeft(player.id)
                const wonTrick = trickWin?.winnerId === player.id
                const tensWon = wonTrick ? trickWin.tens : 0
                return (
                  <div key={player.id}
                    className={`table-seat ${teamClass} ${isTurn ? 'is-turn' : ''} ${isMe ? 'is-me' : ''} ${v.y < -0.5 ? 'is-top' : ''} ${collecting?.winnerId === player.id ? 'is-collecting-winner' : ''}`}
                    style={seatPos}>
                    {inGame && !isMe && count > 0 && (
                      <div className="seat-cards" title={`${count} cards left`}>
                        {Array.from({ length: Math.min(3, count) }, (_, k) => <CardBack key={k} />)}
                        <span className="seat-count">{count}</span>
                      </div>
                    )}
                    {wonTrick && (
                      <span key={trickWin.id} className={`seat-float ${tensWon ? 'has-tens' : ''}`}>
                        {tensWon ? `+${tensWon} ${tensWon === 1 ? 'ten' : 'tens'}` : 'Won the trick'}
                      </span>
                    )}
                    <div className="seat-avatar">{initials(player.name)}</div>
                    <div className="seat-name">
                      {player.id === hostId && <span className="host-mark" title="Host">♛</span>}
                      {isMe ? 'You' : player.name}
                    </div>
                  </div>
                )
              })}

              {roundMessage && (
                <div className={`round-banner ${roundTone}`} role="status">
                  <span className="round-banner-title">{roundMessage}</span>
                  <span className="round-banner-sub">Dealing the next hand…</span>
                </div>
              )}
            </div>
          </div>

          {!inGame && !roundMessage && (
            <div className="lobby">
              <p className="lobby-label">Room code</p>
              <div className="lobby-code-row">
                <span className="lobby-code">{roomCode}</span>
                <button className="btn btn-ghost btn-small" onClick={copyRoomCode}>Copy code</button>
              </div>

              <div className="lobby-teams">
                {[['A', teamA], ['B', teamB]].map(([team, members]) => {
                  const mine = members.some(p => p.id === socket.id)
                  return (
                    <section key={team} className={`lobby-team team-${team.toLowerCase()} ${mine ? 'is-mine' : ''}`}>
                      <h3>Team {team}</h3>
                      <ul>
                        {members.map(p => (
                          <li key={p.id}>
                            <span className="chip-avatar">{initials(p.name)}</span>
                            {p.name}{p.id === socket.id && ' (you)'}
                            {p.id === hostId && <span className="host-mark" title="Host">♛</span>}
                          </li>
                        ))}
                        {members.length === 0 && <li className="lobby-empty">Empty seat</li>}
                      </ul>
                      <button className="btn btn-team btn-small" onClick={() => joinTeam(team)} disabled={mine}>
                        {mine ? 'Your team' : `Join team ${team}`}
                      </button>
                    </section>
                  )
                })}
              </div>

              {hostId === socket.id ? (
                <button className="btn btn-brass" onClick={startGame}>Deal the cards</button>
              ) : (
                <p className="lobby-wait">Waiting for the host to deal…</p>
              )}
            </div>
          )}

          {hand.length > 0 && (
            <div className="hand-area">
              <div className="hand-bar">
                <p className={`turn-pill ${isMyTurn ? 'is-mine' : ''}`} aria-live="polite">
                  {isMyTurn ? (tableCards.length === 0 ? 'Your lead. Play any card.' : 'Your turn') : `${currentTurnName} is playing…`}
                </p>
                {lastTrick.length > 0 && (
                  <button className="btn btn-ghost btn-small" onClick={() => setShowLastTrick(true)}>Last trick</button>
                )}
              </div>
              <div className={`hand-fan ${isMyTurn ? 'is-my-turn' : ''}`} style={{ '--count': sortedHand.length }}>
                {sortedHand.map((card, i) => {
                  const legal = isLegalPlay(card, hand, tableCards)
                  const offset = (i - (sortedHand.length - 1) / 2).toFixed(1)
                  return (
                    <div key={`${dealId}-${cardKey(card)}`} className={`hand-slot ${isMyTurn && legal ? 'is-playable' : ''} ${isMyTurn && !legal ? 'is-blocked' : ''}`}
                      style={{ '--offset': offset, '--deal-delay': `${i * 45}ms` }}>
                      <PlayingCard as="button" type="button" card={card} className="hand-card" onClick={() => playCard(card)} />
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {showLastTrick && (
            <div className="modal-backdrop" onClick={() => setShowLastTrick(false)}>
              <div className="modal" role="dialog" aria-modal="true" aria-labelledby="last-trick-title" onClick={(e) => e.stopPropagation()}>
                <h3 id="last-trick-title">Last trick</h3>
                <div className="last-trick-cards">
                  {lastTrick.map((card) => (
                    <figure key={cardKey(card)} className={card.playerId === trickWinnerId(lastTrick, trumpSuit) ? 'is-winner' : ''}>
                      <PlayingCard card={card} />
                      <figcaption>{card.playerId === socket.id ? 'You' : nameOf(card.playerId)}</figcaption>
                    </figure>
                  ))}
                </div>
                <button className="btn btn-ghost btn-small" autoFocus onClick={() => setShowLastTrick(false)}>Close</button>
              </div>
            </div>
          )}
        </main>
      )}

      <div className="toast-stack" aria-live="polite">
        {toasts.map(t => <div key={t.id} className="toast">{t.text}</div>)}
      </div>
    </div>
  )
}

export default App
