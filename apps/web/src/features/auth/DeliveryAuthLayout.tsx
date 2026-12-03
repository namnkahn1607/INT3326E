import type { ReactNode } from 'react'
import './delivery-auth.css'

export function DeliveryAuthLayout({ children, registration = false }: { children: ReactNode; registration?: boolean }) {
  return <main className={'delivery-auth' + (registration ? ' delivery-auth--register' : '')} data-theme="light">
    <div className="delivery-auth-art" aria-hidden="true">
      <span className="delivery-auth-orbit delivery-auth-orbit--large" /><span className="delivery-auth-orbit delivery-auth-orbit--small" />
      <span className="delivery-auth-orbit delivery-auth-orbit--dot" />
      <img src="/assets/images/login_delivery_hero.png" alt="" width="1448" height="1086" fetchPriority="high" decoding="async" />
    </div>
    <section className="delivery-auth-panel" aria-labelledby="auth-title"><div className="delivery-auth-content">{children}</div></section>
  </main>
}
