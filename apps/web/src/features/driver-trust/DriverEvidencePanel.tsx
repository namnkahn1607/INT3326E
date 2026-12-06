import { useEffect, useState } from 'react'
import { uploadShipmentEvidence, type EvidenceKind } from '../../api/endpoints/driver-trust'
import { Icon } from '../../components/ui/Icon'
import { ProofCamera } from './ProofCamera'
import { TrustImage } from './TrustImage'
import { useShipmentEvidence } from './useDriverTrust'
import { evidenceLabels } from './labels'
import './driver-trust.css'

export function DriverEvidencePanel({ shipmentId, proof, disabled, onBusy }: {
  shipmentId: string; proof: ReturnType<typeof useShipmentEvidence>; disabled: boolean; onBusy: (busy: boolean) => void
}) {
  const [editing, setEditing] = useState<EvidenceKind | null>(null)
  useEffect(() => () => onBusy(false), [onBusy])
  if (proof.enabled === false) return null
  function close() { setEditing(null); onBusy(false) }
  const data = proof.data
  const allCaptured = !!data && data.requiredKinds.every(kind =>
    data.evidence.some(item => item.referenceId === data.referenceId && item.kind === kind))
  return <section className="trust-panel" aria-labelledby="driver-evidence-title">
    <div className="trust-panel-head">
      <h2 id="driver-evidence-title">Ảnh minh chứng</h2>
      {data && !proof.error && (
        <span className="trust-status" data-tone={allCaptured ? 'approved' : 'pending'}>
          {allCaptured ? 'Đã đủ ảnh' : 'Cần chụp ảnh'}
        </span>
      )}
    </div>
    {proof.error ? <div><p role="alert">{proof.error}</p><button type="button" className="btn btn-outline" onClick={proof.refresh}>Thử lại minh chứng</button></div>
      : !data ? <p role="status">Đang kiểm tra ảnh cần chụp…</p> : <>
        <p className="trust-meta">{data.receiptRequired ? 'Chụp ảnh xác nhận nhận bàn giao trước khi tiếp tục giao đơn.' : data.requiredKinds.includes('PICKUP_SELFIE')
          ? 'Chụp rõ mặt bạn và kiện hàng trước khi xác nhận đã lấy hàng.' : 'Chụp kiện hàng tại thời điểm bàn giao cho người nhận. Tránh chụp người nhận hoặc giấy tờ riêng tư.'}</p>
        <div className="trust-photo-grid">{data.requiredKinds.map(kind => {
          const saved = data.evidence.find(item => item.referenceId === data.referenceId && item.kind === kind)
          return <div key={kind} className="trust-capture-slot">
            {saved ? <TrustImage key={saved.uploadedAt} id={saved.id} shipmentId={shipmentId} label={evidenceLabels[kind]} /> : (
              <div className="trust-capture-empty">
                <Icon name="camera" />
                <p>{evidenceLabels[kind]} · Chưa có ảnh</p>
              </div>
            )}
            <button type="button" className="btn btn-outline" disabled={disabled || editing !== null}
              onClick={() => { onBusy(true); setEditing(kind) }}>{saved ? 'Chụp lại ' : 'Chụp '}{evidenceLabels[kind].toLocaleLowerCase('vi')}</button>
          </div>
        })}</div>
        {editing && <ProofCamera key={editing} kind={editing} label={evidenceLabels[editing]} onClose={close}
          onUse={async (blob, signal) => { await uploadShipmentEvidence(shipmentId, editing, blob, signal); close(); proof.refresh() }} />}
      </>}
  </section>
}
