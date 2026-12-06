import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { CustomerIdentityContext } from './customer-identity'
import { getCustomerAvatar, getCustomerSettings } from '../../api/endpoints/customer-account'

export function CustomerIdentityProvider({ children, userId }: { children: ReactNode; userId?: string }) {
  const [identity, setIdentity] = useState<{ fullName: string | null; avatarUrl: string | null }>({ fullName: null, avatarUrl: null })
  const currentUrl = useRef<string | null>(null)
  const revision = useRef(0)
  const update = useCallback((fullName: string, avatar?: Blob | null) => {
    revision.current++
    if (avatar === undefined) { setIdentity(previous => ({ ...previous, fullName })); return }
    const next = avatar && URL.createObjectURL ? URL.createObjectURL(avatar) : null
    const previous = currentUrl.current; currentUrl.current = next
    setIdentity({ fullName, avatarUrl: next })
    if (previous) URL.revokeObjectURL(previous)
  }, [])
  useEffect(() => {
    if (!userId) return
    const controller = new AbortController(), version = revision.current
    getCustomerSettings(controller.signal).then(async profile => {
      if (controller.signal.aborted || revision.current !== version) return
      update(profile.fullName, profile.avatarVersion ? undefined : null)
      const avatarRevision = revision.current
      if (profile.avatarVersion) {
        const avatar = await getCustomerAvatar(controller.signal)
        if (!controller.signal.aborted && revision.current === avatarRevision) update(profile.fullName, avatar)
      }
    }).catch(() => { /* Account pages expose errors; the header retains its safe fallback. */ })
    return () => controller.abort()
  }, [userId, update])
  useEffect(() => () => { if (currentUrl.current) URL.revokeObjectURL(currentUrl.current) }, [])
  return <CustomerIdentityContext.Provider value={{ ...identity, update }}>{children}</CustomerIdentityContext.Provider>
}
