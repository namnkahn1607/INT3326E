import { EmailAuthProvider, reauthenticateWithCredential, updatePassword, verifyBeforeUpdateEmail } from 'firebase/auth'
import { getClientAuth } from '../auth/firebase'

type CredentialChange = { kind: 'email' | 'password'; value: string }

const expiredSession = 'Phiên đăng nhập đã thay đổi. Vui lòng đăng nhập lại.'

function changeError(error: unknown, kind: CredentialChange['kind']) {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : null
  switch (code) {
    case 'auth/wrong-password':
    case 'auth/invalid-credential': return 'Mật khẩu hiện tại chưa đúng.'
    case 'auth/invalid-email': return 'Vui lòng nhập email hợp lệ.'
    case 'auth/email-already-in-use': return 'Email này đã được sử dụng. Hãy nhập email khác.'
    case 'auth/password-does-not-meet-requirements':
    case 'auth/weak-password': return 'Mật khẩu mới chưa đủ mạnh. Hãy thử mật khẩu dài hơn và dùng nhiều loại ký tự.'
    case 'auth/too-many-requests': return 'Bạn đã thử quá nhiều lần. Vui lòng chờ rồi thử lại.'
    case 'auth/network-request-failed': return 'Chưa kết nối được dịch vụ tài khoản. Kiểm tra mạng và thử lại.'
    case 'auth/requires-recent-login':
    case 'auth/user-token-expired':
    case 'auth/user-mismatch': return expiredSession
    default: return kind === 'email'
      ? 'Chưa gửi được email xác nhận. Vui lòng thử lại.'
      : 'Chưa đổi được mật khẩu. Vui lòng thử lại.'
  }
}

export async function changeDriverCredential(driverUid: string, currentPassword: string, change: CredentialChange) {
  const auth = getClientAuth()
  const user = auth.currentUser
  if (!user?.email || user.uid !== driverUid) throw new Error(expiredSession)
  if (!user.providerData.some(provider => provider.providerId === EmailAuthProvider.PROVIDER_ID)) {
    throw new Error('Tính năng này dành cho tài khoản dùng email và mật khẩu. Vui lòng liên hệ quản trị viên để được hỗ trợ.')
  }
  if (change.kind === 'email' && change.value.toLowerCase() === user.email.toLowerCase()) {
    throw new Error('Email mới cần khác email hiện tại.')
  }

  try {
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, currentPassword))
  } catch (cause) {
    throw new Error(changeError(cause, change.kind), { cause })
  }
  if (auth.currentUser !== user) throw new Error(expiredSession)

  try {
    if (change.kind === 'email') await verifyBeforeUpdateEmail(user, change.value)
    else await updatePassword(user, change.value)
  } catch (cause) {
    throw new Error(changeError(cause, change.kind), { cause })
  }
}
