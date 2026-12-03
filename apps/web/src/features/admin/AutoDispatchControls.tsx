import { useCallback, useEffect, useRef, useState } from 'react'
import { getDispatchPolicy, setDispatchPolicy, type DispatchPolicy } from '../../api/endpoints/auto-dispatch'
import { Icon } from '../../components/ui/Icon'
import { adminErrorMessage } from './admin-errors'
import './auto-dispatch.css'

export function AutoDispatchControls({ disabled, onChanged, onLock }: {
  disabled: boolean; onChanged: () => void; onLock: (value: boolean) => void
}) {
  const [policy, setPolicy] = useState<DispatchPolicy | null>(null)
  const [loading, setLoading] = useState(true), [saving, setSaving] = useState(false)
  const [error, setError] = useState<unknown>(), [attempted, setAttempted] = useState(false)
  const reading = useRef<AbortController | null>(null), writing = useRef<AbortController | null>(null)
  const working = useRef(false), mounted = useRef(false)
  const button = useRef<HTMLButtonElement>(null), restoreFocus = useRef(false)
  const load = useCallback(() => {
    reading.current?.abort()
    const controller = new AbortController(); reading.current = controller
    return getDispatchPolicy(controller.signal).then(next => {
      if (!controller.signal.aborted) { setPolicy(next); setError(undefined) }
    }).catch(cause => {
      if (!controller.signal.aborted) { setError(cause); setPolicy(null) }
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
  }, [])
  useEffect(() => {
    mounted.current = true
    void load()
    return () => { mounted.current = false; reading.current?.abort(); writing.current?.abort() }
  }, [load])
  useEffect(() => {
    const timer = setInterval(() => { if (!working.current && !disabled && document.visibilityState !== 'hidden') void load() }, 10000)
    return () => clearInterval(timer)
  }, [load, disabled])
  useEffect(() => {
    if (!saving && !loading && !disabled && restoreFocus.current) {
      restoreFocus.current = false
      if (document.activeElement === document.body || document.activeElement === button.current) button.current?.focus()
    }
  }, [saving, loading, disabled])

  async function toggle() {
    if (working.current || disabled || loading) return
    restoreFocus.current = document.activeElement === button.current
    setAttempted(true)
    if (!policy) { setLoading(true); await load(); return }
    working.current = true; setSaving(true); onLock(true); setError(undefined); reading.current?.abort()
    const controller = new AbortController(); writing.current = controller
    let failure: unknown
    try {
      const next = await setDispatchPolicy(!policy.enabled, controller.signal)
      if (mounted.current) setPolicy(next)
    } catch (cause) { failure = cause }
    finally {
      if (mounted.current) {
        // Read back uncertain writes; never toggle again automatically.
        await load()
        if (mounted.current) {
          if (failure) setError(failure)
          working.current = false; setSaving(false); onLock(false); onChanged()
        }
      }
    }
  }
  const unavailable = !!policy && !policy.enabled && !policy.runtimeEnabled
  const hint = unavailable ? 'Dịch vụ tự gán chưa được kích hoạt. Bạn vẫn có thể phân công thủ công.' :
    error ? adminErrorMessage(error) : 'Bật để tự tìm tài xế phù hợp ngay và tiếp tục điều phối khi có đơn. Tắt chỉ dừng nhận đơn mới.'
  return <div className="auto-dispatch-toolbar-control">
    <button ref={button} type="button" className="btn btn-secondary auto-dispatch-toggle" role="switch" aria-label="Tự động phân công"
      aria-describedby="auto-dispatch-help" aria-checked={policy?.enabled ?? false} aria-busy={loading || saving}
      disabled={disabled || loading || saving || unavailable} title={hint} onClick={() => void toggle()}>
      <Icon name="send" /><span>{saving ? 'Đang lưu…' : loading ? 'Đang kiểm tra…' : unavailable ? 'Tự gán: Chưa kích hoạt' :
        !policy ? 'Kiểm tra tự gán' : policy.enabled ? 'Tự gán: Bật' : 'Tự gán: Tắt'}</span><span className="auto-dispatch-switch" aria-hidden="true" />
    </button>
    <span id="auto-dispatch-help" className="auto-dispatch-sr-only">{hint}</span>
    {attempted && error !== undefined && <span className="auto-dispatch-inline-error" role="alert" title={adminErrorMessage(error)}>Chưa xác nhận được thao tác. Kiểm tra lại trạng thái.</span>}
  </div>
}
