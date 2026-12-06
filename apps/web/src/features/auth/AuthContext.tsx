import { useEffect, useRef, useState, type ReactNode } from 'react'
import { onIdTokenChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth'
import { ApiError, apiClient } from '../../api/client'
import { AuthContext, type UserProfile } from './context'
import { getClientAuth } from './firebase'
import { parseAccount, setTokenReader } from './session'
import { claimDriverSession, driverSessionError, type DriverSession } from './driver-session'
import { updateDriverSessionToken } from './driver-session-state'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [setup] = useState(() => {
    try { return { auth: getClientAuth(), error: null } }
    catch (cause) { return { auth: null, error: cause instanceof Error ? cause.message : 'Không khởi tạo được đăng nhập.' } }
  })
  const [user, setUser] = useState<UserProfile | null>(null)
  const [token, setToken] = useState<string | null>(null)
  const [loading, setLoading] = useState(!!setup.auth)
  const [error, setError] = useState<string | null>(setup.error)
  const version = useRef(0)
  const lastIdentity = useRef<string | null>(null)
  const driverSession = useRef<DriverSession | null>(null)
  const pendingDriver = useRef<{ uid: string; promise: Promise<DriverSession | null> } | null>(null)
  const wantedDriver = useRef<string | null>(null)

  useEffect(() => {
    const auth = setup.auth
    if (!auth) return
    let active = true
    setTokenReader(async () => {
      const current = auth.currentUser
      if (!current) return null
      const jwt = await current.getIdToken()
      updateDriverSessionToken(current.uid, jwt)
      return jwt
    })
    const unsubscribe = onIdTokenChanged(auth, async currentUser => {
      if (!active) return
      const currentVersion = ++version.current
      wantedDriver.current = currentUser?.uid ?? null
      if (lastIdentity.current !== (currentUser?.uid ?? null)) {
        pendingDriver.current = null
        const previous = driverSession.current; driverSession.current = null
        if (previous) void previous.release().catch(() => {})
        setLoading(true)
        setUser(null)
        setToken(null)
      }
      lastIdentity.current = currentUser?.uid ?? null
      setError(null)
      try {
        if (currentUser) {
          const jwt = await currentUser.getIdToken()
          const profile = parseAccount(await apiClient('/auth/me', { token: jwt }))
          if (profile.id !== currentUser.uid) throw new Error('Account mismatch')
          if (!active || version.current !== currentVersion) return
          if (profile.role === 'DRIVER') {
            if (driverSession.current?.uid === profile.id) await driverSession.current.renew(jwt)
            else {
              if (pendingDriver.current?.uid !== profile.id) pendingDriver.current = { uid: profile.id, promise: claimDriverSession(profile.id, jwt) }
              const pending = pendingDriver.current
              const lease = await pending.promise
              if (pendingDriver.current === pending) pendingDriver.current = null
              if (!active || version.current !== currentVersion) {
                if (!active || wantedDriver.current !== profile.id) lease?.dispose()
                return
              }
              driverSession.current = lease
            }
          } else if (driverSession.current) {
            const previous = driverSession.current; driverSession.current = null
            void previous.release().catch(() => {})
          }
          if (!active || version.current !== currentVersion) return
          updateDriverSessionToken(profile.id, jwt)
          setToken(jwt)
          setUser(profile.role === 'DRIVER'
            ? { ...profile, displayName: currentUser.displayName?.trim() || profile.displayName,
              ...(currentUser.photoURL ? { photoURL: currentUser.photoURL } : {}) }
            : profile)
        }
      } catch (cause) {
        if (active && version.current === currentVersion) {
          pendingDriver.current = null
          setUser(null)
          setToken(null)
          driverSession.current?.dispose(); driverSession.current = null
          const message = cause instanceof ApiError && cause.status === 503
            ? 'Dịch vụ đăng nhập đang tạm gián đoạn. Vui lòng kiểm tra lại sau ít phút.'
            : driverSessionError(cause) ?? 'Không xác nhận được quyền tài khoản. Hãy đăng nhập lại hoặc liên hệ người quản trị.'
          setError(message)
        }
      } finally {
        if (active && version.current === currentVersion) setLoading(false)
      }
    }, () => {
      if (!active) return
      ++version.current
      wantedDriver.current = null
      driverSession.current?.dispose(); driverSession.current = null
      setUser(null)
      setToken(null)
      setError('Phiên đăng nhập đã kết thúc. Vui lòng đăng nhập lại.')
      setLoading(false)
    })
    return () => {
      active = false; unsubscribe(); setTokenReader(async () => null)
      driverSession.current?.dispose(); driverSession.current = null
    }
  }, [setup])

  useEffect(() => {
    if (user?.role !== 'DRIVER' || !setup.auth) return
    let live = true, busy = false
    const timer = setInterval(() => {
      const lease = driverSession.current, current = setup.auth?.currentUser
      if (!lease || !current || current.uid !== lease.uid || busy) return
      busy = true
      void current.getIdToken().then(jwt => lease.renew(jwt)).catch(cause => {
        const message = driverSessionError(cause)
        if (live && message && driverSession.current === lease) {
          ++version.current; lease.dispose(); driverSession.current = null
          setUser(null); setToken(null); setError(message)
        }
      }).finally(() => { busy = false })
    }, 30_000)
    return () => { live = false; clearInterval(timer) }
  }, [user?.id, user?.role, setup])

  const login = async (email: string, password: string) => {
    await signInWithEmailAndPassword(getClientAuth(), email, password)
  }

  const logout = async () => {
    ++version.current
    wantedDriver.current = null
    const lease = driverSession.current; driverSession.current = null
    lease?.dispose()
    setLoading(false)
    setUser(null)
    setToken(null)
    if (lease) await lease.release().catch(() => {})
    await signOut(getClientAuth())
  }

  const refresh = async () => {
    const current = getClientAuth().currentUser
    if (!current) throw new Error('Vui lòng đăng nhập lại.')
    await current.getIdToken(true)
  }

  return (
    <AuthContext.Provider value={{ user, token, loading, error, login, logout, refresh }}>
      {children}
    </AuthContext.Provider>
  )
}
