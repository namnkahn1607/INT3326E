import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ApiError } from '../../api/client'
import { deleteCustomerAvatar, deleteCustomerDefaultAddress, getCustomerAvatar, getCustomerDefaultAddress, getCustomerSettings,
  saveCustomerDefaultAddress, updateCustomerSettings, uploadCustomerAvatar, type CustomerSettings } from '../../api/endpoints/customer-account'
import type { ShipmentAddressValue } from './ShipmentAddressModal'
import { useCustomerIdentity } from './customer-identity'

interface Draft { fullName: string; phone: string; companyName: string }
export const profilePhoneValue = (value: string) => value.replace(/[\s().-]/g, '')
export const profileDisplayPhone = (value: string | null) => (value ?? '').replace(/^(\d{4})(\d{3})(\d{3})$/, '$1 $2 $3')
const toDraft = (value: CustomerSettings): Draft => ({ fullName: value.fullName, phone: profileDisplayPhone(value.phone), companyName: value.companyName ?? '' })
function errorMessage(error: unknown) {
  if (error instanceof ApiError && error.status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
  if (error instanceof ApiError && error.status === 413) return 'Ảnh vượt quá 2 MB. Vui lòng chọn ảnh nhỏ hơn.'
  if (error instanceof ApiError && [400, 415].includes(error.status)) return 'Thông tin chưa hợp lệ. Vui lòng kiểm tra lại.'
  return 'Chưa lưu được thay đổi. Kiểm tra kết nối và thử lại.'
}
export function useCustomerProfile() {
  const identity = useCustomerIdentity(), updateIdentity = identity.update
  const [profile, setProfile] = useState<CustomerSettings | null>(null)
  const [address, setAddress] = useState<ShipmentAddressValue | null>(null)
  const [draft, setDraft] = useState<Draft>({ fullName: '', phone: '', companyName: '' })
  const [loading, setLoading] = useState(true), [loadError, setLoadError] = useState<string | null>(null), [revision, setRevision] = useState(0)
  const [addressLoading, setAddressLoading] = useState(true), [addressLoadError, setAddressLoadError] = useState(false), [addressRevision, setAddressRevision] = useState(0)
  const [busy, setBusy] = useState(false), [uploading, setUploading] = useState(false), [addressBusy, setAddressBusy] = useState(false)
  const [editing, setEditing] = useState(false), [addressError, setAddressError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null), [feedback, setFeedback] = useState<string | null>(null)
  const [fields, setFields] = useState<Partial<Record<keyof Draft, string>>>({})
  const sending = useRef(false), photoSending = useRef(false), addressSending = useRef(false), alive = useRef(true)
  const requests = useRef(new Set<AbortController>())
  useEffect(() => {
    const controller = new AbortController()
    getCustomerSettings(controller.signal).then(value => {
      if (controller.signal.aborted) return
      setProfile(value); setDraft(toDraft(value)); setLoading(false); setLoadError(null)
      updateIdentity(value.fullName, value.avatarVersion ? undefined : null)
    }).catch(cause => {
      if (controller.signal.aborted) return
      setLoading(false)
      setLoadError(cause instanceof ApiError && cause.status === 404 ? 'Tính năng hồ sơ chưa sẵn sàng. Vui lòng thử lại sau.'
        : cause instanceof ApiError && cause.status === 401 ? 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
        : 'Kiểm tra kết nối và thử lại.')
    })
    return () => controller.abort()
  }, [revision, updateIdentity])
  useEffect(() => {
    const controller = new AbortController()
    getCustomerDefaultAddress(controller.signal).then(saved => {
      if (!controller.signal.aborted) { setAddress(saved); setAddressLoading(false); setAddressLoadError(false) }
    }).catch(() => { if (!controller.signal.aborted) { setAddressLoading(false); setAddressLoadError(true) } })
    return () => controller.abort()
  }, [addressRevision])
  useEffect(() => {
    if (!profile?.avatarVersion) return
    const controller = new AbortController()
    getCustomerAvatar(controller.signal).then(blob => { if (!controller.signal.aborted) updateIdentity(profile.fullName, blob) })
      .catch(() => { if (!controller.signal.aborted) setError('Ảnh đã được lưu nhưng chưa tải được. Vui lòng thử lại sau.') })
    return () => controller.abort()
  }, [profile?.avatarVersion, profile?.fullName, updateIdentity])
  useEffect(() => {
    alive.current = true
    const pending = requests.current
    return () => { alive.current = false; pending.forEach(controller => controller.abort()) }
  }, [])
  const normalized = { fullName: draft.fullName.trim(), phone: profilePhoneValue(draft.phone) || null, companyName: draft.companyName.trim() || null }
  const dirty = !!profile && (normalized.fullName !== profile.fullName || normalized.phone !== profile.phone || normalized.companyName !== profile.companyName)
  function edit(name: keyof Draft, value: string) {
    setDraft(previous => ({ ...previous, [name]: value })); setFeedback(null); setFields(previous => ({ ...previous, [name]: undefined }))
  }
  async function save(event: FormEvent) {
    event.preventDefault()
    if (!profile || !dirty || sending.current || photoSending.current) return
    const validation: Partial<Record<keyof Draft, string>> = {}
    if (Array.from(normalized.fullName).length < 2 || Array.from(normalized.fullName).length > 100) validation.fullName = 'Nhập họ và tên từ 2 đến 100 ký tự.'
    if (normalized.phone && !/^\+?\d{9,15}$/.test(normalized.phone)) validation.phone = 'Nhập số điện thoại từ 9 đến 15 chữ số.'
    if (Array.from(normalized.companyName ?? '').length > 100) validation.companyName = 'Tên cửa hàng tối đa 100 ký tự.'
    setFields(validation)
    const invalid = (Object.keys(validation) as (keyof Draft)[])[0]
    if (invalid) { document.getElementById('profile-' + invalid)?.focus(); return }
    const controller = new AbortController(); requests.current.add(controller)
    sending.current = true; setBusy(true); setError(null); setFeedback(null)
    try {
      const saved = await updateCustomerSettings(normalized, controller.signal)
      if (!controller.signal.aborted) { setProfile(saved); setDraft(toDraft(saved)); updateIdentity(saved.fullName); setFeedback('Đã lưu thay đổi') }
    } catch (cause) { if (!controller.signal.aborted) setError(errorMessage(cause)) }
    finally { requests.current.delete(controller); sending.current = false; if (alive.current) setBusy(false) }
  }
  async function changePhoto(file?: File) {
    if (!file || photoSending.current || sending.current || !profile) return
    if (file.size > 2 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Chọn ảnh JPG, PNG hoặc WebP không quá 2 MB.'); return
    }
    const controller = new AbortController(); requests.current.add(controller)
    photoSending.current = true; setUploading(true); setError(null); setFeedback(null)
    try {
      const avatarVersion = await uploadCustomerAvatar(file, controller.signal)
      if (!controller.signal.aborted) { setProfile(previous => previous && ({ ...previous, avatarVersion })); setFeedback('Đã cập nhật ảnh đại diện') }
    } catch (cause) { if (!controller.signal.aborted) setError(errorMessage(cause)) }
    finally { requests.current.delete(controller); photoSending.current = false; if (alive.current) setUploading(false) }
  }
  async function removePhoto() {
    if (photoSending.current || sending.current || !profile) return
    const controller = new AbortController(); requests.current.add(controller)
    photoSending.current = true; setUploading(true); setError(null)
    try {
      await deleteCustomerAvatar(controller.signal)
      if (!controller.signal.aborted) { setProfile(previous => previous && ({ ...previous, avatarVersion: null })); updateIdentity(profile.fullName, null); setFeedback('Đã xóa ảnh đại diện') }
    } catch (cause) { if (!controller.signal.aborted) setError(errorMessage(cause)) }
    finally { requests.current.delete(controller); photoSending.current = false; if (alive.current) setUploading(false) }
  }
  async function saveAddress(value: ShipmentAddressValue) {
    if (addressSending.current) return
    const controller = new AbortController(); requests.current.add(controller)
    addressSending.current = true; setAddressBusy(true); setAddressError(null)
    try {
      const saved = await saveCustomerDefaultAddress(value, controller.signal)
      if (!controller.signal.aborted) { setAddress(saved); setEditing(false); setFeedback('Đã lưu địa chỉ lấy hàng') }
    } catch (cause) { if (!controller.signal.aborted) setAddressError(errorMessage(cause)) }
    finally { requests.current.delete(controller); addressSending.current = false; if (alive.current) setAddressBusy(false) }
  }
  async function removeAddress() {
    if (addressSending.current) return
    const controller = new AbortController(); requests.current.add(controller)
    addressSending.current = true; setAddressBusy(true); setError(null)
    try {
      await deleteCustomerDefaultAddress(controller.signal)
      if (!controller.signal.aborted) { setAddress(null); setFeedback('Đã xóa địa chỉ mặc định') }
    } catch (cause) { if (!controller.signal.aborted) setError(errorMessage(cause)) }
    finally { requests.current.delete(controller); addressSending.current = false; if (alive.current) setAddressBusy(false) }
  }
  return { identity, profile, address, draft, loading, loadError, addressLoading, addressLoadError, busy, uploading, addressBusy, editing, addressError, error, feedback, fields,
    dirty, edit, save, changePhoto, removePhoto, saveAddress, removeAddress,
    openAddress: () => { setAddressError(null); setEditing(true) }, closeAddress: () => { if (!addressBusy) setEditing(false) },
    retry: () => { setLoading(true); setLoadError(null); setRevision(value => value + 1) },
    retryAddress: () => { setAddressLoading(true); setAddressLoadError(false); setAddressRevision(value => value + 1) } }
}
