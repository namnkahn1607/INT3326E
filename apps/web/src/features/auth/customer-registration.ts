import { createUserWithEmailAndPassword, EmailAuthProvider, linkWithCredential, signInWithEmailAndPassword } from 'firebase/auth'
import { ApiError, apiClient } from '../../api/client'
import { getClientAuth } from './firebase'
import { parseAccount } from './session'

export type RegistrationFields = { name: string; phone: string; email: string; password: string; confirmation: string }
export function registrationErrors(fields: RegistrationFields): Partial<Record<keyof RegistrationFields, string>> {
  const errors: Partial<Record<keyof RegistrationFields, string>> = {}
  if ([...fields.name.trim()].length < 2 || [...fields.name.trim()].length > 100) errors.name = 'Nhập họ tên từ 2 đến 100 ký tự.'
  if (!/^\+?[0-9]{9,15}$/.test(fields.phone.trim())) errors.phone = 'Nhập số điện thoại từ 9 đến 15 chữ số.'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email.trim()) || fields.email.trim().length > 254) errors.email = 'Nhập địa chỉ email hợp lệ.'
  if (fields.password.length < 8) errors.password = 'Mật khẩu cần ít nhất 8 ký tự.'
  else if (fields.password.length > 4096) errors.password = 'Mật khẩu quá dài. Hãy dùng tối đa 4096 ký tự.'
  if (!fields.confirmation || fields.confirmation !== fields.password) errors.confirmation = 'Mật khẩu nhập lại chưa khớp.'
  return errors
}

export function registrationError(error: unknown): string {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : ''
  if (code === 'auth/email-already-in-use' || code === 'auth/invalid-credential' || code === 'auth/wrong-password') return 'Email đã được sử dụng. Hãy đăng nhập hoặc kiểm tra lại mật khẩu.'
  if (code === 'auth/weak-password' || code === 'auth/password-does-not-meet-requirements') return 'Mật khẩu chưa đáp ứng yêu cầu bảo mật. Hãy chọn mật khẩu mạnh hơn.'
  if (code === 'auth/invalid-email') return 'Địa chỉ email chưa hợp lệ.'
  if (code === 'auth/too-many-requests') return 'Bạn đã thử quá nhiều lần. Vui lòng đợi một chút rồi thử lại.'
  if (code === 'auth/account-mismatch') return 'Đang có phiên tài khoản khác. Hãy quay lại đăng nhập và đăng xuất trước.'
  if (error instanceof ApiError && [401, 403, 409].includes(error.status)) return 'Không thể đăng ký Customer cho tài khoản này. Hãy đăng nhập hoặc liên hệ quản trị viên.'
  return 'Chưa hoàn tất đăng ký. Kiểm tra kết nối rồi thử lại với cùng email và mật khẩu để tiếp tục.'
}

export async function registerCustomer(fields: RegistrationFields) {
  const auth = getClientAuth(), email = fields.email.trim().toLowerCase()
  let account = auth.currentUser
  if (account && account.email?.toLowerCase() !== email) throw { code: 'auth/account-mismatch' }
  if (!account) {
    try { account = (await createUserWithEmailAndPassword(auth, email, fields.password)).user }
    catch (error) {
      if (!error || typeof error !== 'object' || !('code' in error) || error.code !== 'auth/email-already-in-use') throw error
      // Resume an interrupted registration only after proving ownership of the existing Firebase account.
      account = (await signInWithEmailAndPassword(auth, email, fields.password)).user
    }
  }
  if (account.providerData?.length && !account.providerData.some(provider => provider.providerId === 'password')) {
    // An OAuth customer completing this form must actually get the password they entered.
    await linkWithCredential(account, EmailAuthProvider.credential(email, fields.password))
    if (auth.currentUser?.uid !== account.uid) throw { code: 'auth/account-mismatch' }
  }
  const profile = parseAccount(await apiClient('/auth/register-customer', { method: 'POST',
    token: await account.getIdToken(), expectedStatus: 200,
    body: JSON.stringify({ name: fields.name.trim(), phone: fields.phone.trim() }) }))
  if (profile.id !== account.uid || profile.role !== 'CUSTOMER') throw new ApiError(200, 'INVALID_RESPONSE')
  await account.getIdToken(true)
}
