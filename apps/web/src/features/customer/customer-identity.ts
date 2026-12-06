import { createContext, useContext } from 'react'

export const CustomerIdentityContext = createContext<{
  fullName: string | null
  avatarUrl: string | null
  update: (fullName: string, avatar?: Blob | null) => void
}>({ fullName: null, avatarUrl: null, update: () => {} })
export const useCustomerIdentity = () => useContext(CustomerIdentityContext)
