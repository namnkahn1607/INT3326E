import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { CustomerIdentityContext } from './customer-identity'

export function CustomerIdentityProvider({ children }: { children: ReactNode }) {
  const [identity, setIdentity] = useState<{ fullName: string | null; avatarUrl: string | null }>({ fullName: null, avatarUrl: null })
  const currentUrl = useRef<string | null>(null)
  const update = useCallback((fullName: string, avatar?: Blob | null) => {
    if (avatar === undefined) { setIdentity(previous => ({ ...previous, fullName })); return }
    const next = avatar && URL.createObjectURL ? URL.createObjectURL(avatar) : null
    const previous = currentUrl.current; currentUrl.current = next
    setIdentity({ fullName, avatarUrl: next })
    if (previous) URL.revokeObjectURL(previous)
  }, [])
  useEffect(() => () => { if (currentUrl.current) URL.revokeObjectURL(currentUrl.current) }, [])
  return <CustomerIdentityContext.Provider value={{ ...identity, update }}>{children}</CustomerIdentityContext.Provider>
}
