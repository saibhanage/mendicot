// Brass studs running along the middle of the table's rail.
export function RailStuds({ box }) {
  if (!box || box.w <= 0) return null
  const { w, h, rail } = box
  const half = rail / 2
  const r = (Math.min(w, h) - rail) / 2
  return (
    <svg className="rail-studs" aria-hidden="true" width={w} height={h}>
      <defs>
        <radialGradient id="stud" cx="35%" cy="30%" r="80%">
          <stop offset="0" stopColor="#fff3c4" />
          <stop offset="0.45" stopColor="#d9a441" />
          <stop offset="1" stopColor="#7a5418" />
        </radialGradient>
      </defs>
      <rect x={half} y={half} width={w - rail} height={h - rail} rx={r} ry={r}
        fill="none" stroke="url(#stud)" strokeWidth={Math.max(3, rail * 0.24)}
        strokeLinecap="round" strokeDasharray={`0 ${Math.max(16, rail * 1.4)}`} />
    </svg>
  )
}

// A rangoli-style medallion printed on the felt, where the tricks land.
const petal = (inner, outer, width) =>
  `M0 ${-inner} C ${width} ${-(inner + outer) / 2}, ${width * 0.6} ${-outer + 4}, 0 ${-outer} ` +
  `C ${-width * 0.6} ${-outer + 4}, ${-width} ${-(inner + outer) / 2}, 0 ${-inner} Z`

const range = (n) => Array.from({ length: n }, (_, i) => i)

export function FeltMedallion() {
  return (
    <svg className="felt-medallion" viewBox="-100 -100 200 200" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="0.7">
        <circle r="95" strokeDasharray="0.1 4.6" strokeLinecap="round" strokeWidth="1.6" />
        <circle r="90" />
        <circle r="87" strokeWidth="0.4" />
        {range(24).map(i => (
          <path key={`o${i}`} d={petal(58, 86, 7)} transform={`rotate(${i * 15})`} fill="currentColor" fillOpacity="0.05" />
        ))}
        <circle r="58" />
        {range(12).map(i => (
          <path key={`m${i}`} d={petal(30, 56, 12)} transform={`rotate(${i * 30 + 15})`} fill="currentColor" fillOpacity="0.06" />
        ))}
        {range(12).map(i => (
          <circle key={`d${i}`} cy="-62" r="1.6" transform={`rotate(${i * 30})`} fill="currentColor" stroke="none" />
        ))}
        <circle r="30" />
        <circle r="26" strokeDasharray="0.1 3" strokeLinecap="round" strokeWidth="1.4" />
        {range(8).map(i => (
          <path key={`i${i}`} d={petal(6, 22, 6)} transform={`rotate(${i * 45})`} fill="currentColor" fillOpacity="0.08" />
        ))}
        <circle r="5" fill="currentColor" fillOpacity="0.15" />
      </g>
    </svg>
  )
}
