let owner: { uid: string; jwt: string; secret: string } | null = null
export function setDriverSessionOwner(value: typeof owner) { owner = value }
export function updateDriverSessionToken(uid: string, jwt: string) { if (owner?.uid === uid) owner.jwt = jwt }
export function driverSessionHeader(jwt: string | null) { return owner?.jwt === jwt ? owner?.secret : undefined }
export function clearDriverSessionOwner(secret: string) { if (owner?.secret === secret) owner = null }
