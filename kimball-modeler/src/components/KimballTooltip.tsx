import { useState, useRef, useEffect } from 'react'
import { Info } from 'lucide-react'

interface Props {
  reason: string
}

export function KimballTooltip({ reason }: Props) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [])

  // Parse **bold** markdown
  function renderReason(text: string) {
    const parts = text.split(/(\*\*[^*]+\*\*)/)
    return parts.map((p, i) =>
      p.startsWith('**') ? (
        <strong key={i} className="text-blue-300">
          {p.slice(2, -2)}
        </strong>
      ) : (
        <span key={i}>{p}</span>
      )
    )
  }

  return (
    <div ref={ref} className="relative inline-flex items-center" style={{ zIndex: 9999 }}>
      <button
        onClick={(e) => {
          e.stopPropagation()
          setOpen((v) => !v)
        }}
        className="text-slate-500 hover:text-blue-400 transition-colors ml-1 flex-shrink-0"
        title="Kimball explanation"
      >
        <Info size={12} />
      </button>
      {open && (
        <div
          className="absolute left-4 top-0 bg-slate-800 border border-blue-500/40 rounded-lg p-3 shadow-xl text-xs leading-relaxed"
          style={{ width: 260, zIndex: 9999 }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-start gap-2">
            <span className="text-blue-400 mt-0.5 flex-shrink-0">💡</span>
            <p className="text-slate-200">{renderReason(reason)}</p>
          </div>
        </div>
      )}
    </div>
  )
}
