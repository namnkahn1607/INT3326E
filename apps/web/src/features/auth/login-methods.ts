import { browserLocalPersistence, browserPopupRedirectResolver, browserSessionPersistence, FacebookAuthProvider,
  GoogleAuthProvider, sendPasswordResetEmail, setPersistence, signInWithPopup } from 'firebase/auth'
import { getClientAuth } from './firebase'

export async function setLoginPersistence(remember: boolean) {
  await setPersistence(getClientAuth(), remember ? browserLocalPersistence : browserSessionPersistence)
}
export async function loginWithProvider(provider: 'google' | 'facebook', remember: boolean) {
  await setLoginPersistence(remember)
  const accountProvider = provider === 'google' ? new GoogleAuthProvider() : new FacebookAuthProvider()
  if (provider === 'facebook') accountProvider.addScope('email')
  await signInWithPopup(getClientAuth(), accountProvider, browserPopupRedirectResolver)
}
export async function requestPasswordReset(email: string) {
  try { await sendPasswordResetEmail(getClientAuth(), email.trim()) }
  catch (cause) {
    // Acknowledge missing accounts identically; never disclose whether an email is registered.
    if (codeOf(cause) !== 'auth/user-not-found') throw cause
  }
}
function codeOf(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : ''
}
export function loginError(error: unknown) {
  switch (codeOf(error)) {
    case 'auth/invalid-email': return 'Vui lòng nhập email hợp lệ.'
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found': return 'Email hoặc mật khẩu chưa đúng. Vui lòng kiểm tra và thử lại.'
    case 'auth/too-many-requests': return 'Bạn đã thử quá nhiều lần. Vui lòng đợi một chút rồi thử lại.'
    case 'auth/network-request-failed': return 'Không thể kết nối. Hãy kiểm tra mạng và thử lại.'
    case 'auth/user-disabled': return 'Tài khoản đang bị vô hiệu hóa. Vui lòng liên hệ quản trị viên.'
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request': return 'Bạn đã đóng cửa sổ đăng nhập. Có thể thử lại khi sẵn sàng.'
    case 'auth/popup-blocked': return 'Trình duyệt đã chặn cửa sổ đăng nhập. Hãy cho phép cửa sổ bật lên rồi thử lại.'
    case 'auth/operation-not-allowed':
    case 'auth/unauthorized-domain': return 'Cách đăng nhập này chưa khả dụng. Vui lòng dùng email và mật khẩu.'
    case 'auth/account-exists-with-different-credential': return 'Email này đang dùng cách đăng nhập khác. Hãy đăng nhập bằng phương thức đã sử dụng trước đó.'
    case 'auth/web-storage-unsupported': return 'Trình duyệt đang chặn lưu phiên đăng nhập. Hãy cho phép lưu dữ liệu rồi thử lại.'
    default: return 'Chưa thể hoàn tất yêu cầu. Vui lòng thử lại hoặc liên hệ quản trị viên.'
  }
}
