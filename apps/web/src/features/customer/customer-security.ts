import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from 'firebase/auth'
import { getClientAuth } from '../auth/firebase'

export function customerSecurityInfo() {
  try {
    const user = getClientAuth().currentUser
    return { canChangePassword: !!user?.email && user.providerData.some(provider => provider.providerId === 'password'),
      verifiedPhone: user?.phoneNumber ?? null, emailVerified: user?.emailVerified ?? false }
  } catch { return { canChangePassword: false, verifiedPhone: null, emailVerified: false } }
}
export async function changeCustomerPassword(currentPassword: string, newPassword: string) {
  const auth = getClientAuth(), user = auth.currentUser
  if (!user?.email) throw new Error('Phiên đăng nhập đã kết thúc. Vui lòng đăng nhập lại.')
  try {
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, currentPassword))
    if (auth.currentUser?.uid !== user.uid) throw new Error('Phiên đăng nhập đã thay đổi.')
    await updatePassword(user, newPassword)
  } catch (cause) {
    const code = cause && typeof cause === 'object' && 'code' in cause ? cause.code : ''
    if (['auth/wrong-password', 'auth/invalid-credential'].includes(String(code))) throw new Error('Mật khẩu hiện tại chưa đúng.', { cause })
    if (code === 'auth/weak-password' || code === 'auth/password-does-not-meet-requirements') throw new Error('Mật khẩu mới chưa đáp ứng yêu cầu bảo mật. Hãy chọn mật khẩu mạnh hơn.', { cause })
    if (code === 'auth/too-many-requests') throw new Error('Bạn đã thử quá nhiều lần. Vui lòng chờ rồi thử lại.', { cause })
    if (code === 'auth/network-request-failed') throw new Error('Chưa kết nối được dịch vụ tài khoản. Kiểm tra mạng và thử lại.', { cause })
    throw new Error('Chưa đổi được mật khẩu. Vui lòng đăng nhập lại và thử lại.', { cause })
  }
}
