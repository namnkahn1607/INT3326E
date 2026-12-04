import { useEffect, useId, useRef, type ReactNode } from 'react'

export function TrustDialog({ title, busy, onClose, children }: { title: string; busy: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null), titleId = useId()
  useEffect(() => {
    const dialog = ref.current, previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (dialog?.showModal) dialog.showModal()
    else dialog?.setAttribute('open', '')
    return () => { dialog?.close?.(); previous?.focus() }
  }, [])
  return <dialog ref={ref} className="trust-dialog trust-panel" aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); if (!busy) onClose() }}>
    <h2 id={titleId}>{title}</h2>{children}
    <div className="trust-actions"><button type="button" className="btn btn-outline" disabled={busy} onClick={onClose}>Đóng</button></div>
  </dialog>
}
