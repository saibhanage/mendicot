import { useEffect, useState } from 'react'

// Measures the table's border box and rail width, kept current with a ResizeObserver.
// Pass the element itself (from a callback ref) so measuring starts whenever the table mounts.
export function useTableBox(table) {
  const [box, setBox] = useState(null)
  useEffect(() => {
    if (!table) return
    const measure = () => {
      const rail = parseFloat(getComputedStyle(table).borderTopWidth) || 0
      setBox({ w: table.offsetWidth, h: table.offsetHeight, rail })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(table)
    return () => ro.disconnect()
  }, [table])
  return box
}

// Where a ray from the table's centre in direction (x, y) crosses the middle of the rail.
// The table is a stadium (a rectangle with round ends), so seats follow that shape exactly.
// Returns an offset in px from the centre of the felt.
export function pointOnRail(box, x, y) {
  if (!box) return null
  const a = box.w / 2 - box.rail / 2
  const b = box.h / 2 - box.rail / 2
  const r = Math.min(a, b)
  const wide = a >= b
  // Along the straight sides
  const t0 = wide ? b / Math.abs(y) : a / Math.abs(x)
  const along = wide ? Math.abs(x * t0) : Math.abs(y * t0)
  if (Number.isFinite(t0) && along <= (wide ? a - r : b - r)) return { x: x * t0, y: y * t0 }
  // Round ends: intersect with the end circle on the ray's side
  const cx = wide ? Math.sign(x) * (a - r) : 0
  const cy = wide ? 0 : Math.sign(y) * (b - r)
  const dc = x * cx + y * cy
  const t = dc + Math.sqrt(Math.max(0, dc * dc - (cx * cx + cy * cy) + r * r))
  return { x: x * t, y: y * t }
}
