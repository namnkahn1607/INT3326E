export function CustomerBackdrop() {
  return <div className="pf-customer-backdrop pf-backdrop--edges" aria-hidden="true">
    {(['left', 'right'] as const).map(side => <svg key={side} className={'pf-backdrop-route pf-backdrop-route--side pf-backdrop-edge--' + side} viewBox="0 0 40 600" fill="none">
      <path d="M20 0V600" stroke="currentColor" strokeWidth="1.5" strokeDasharray="5 10" />
      <g className="pf-backdrop-parcel pf-backdrop-parcel--side" strokeLinecap="round" strokeLinejoin="round">
        <rect x="-10" y="-11" width="20" height="22" rx="3" fill="var(--pf-backdrop-fill, white)" stroke="currentColor" strokeWidth="1.5" />
        <path d="M-3-11v8h6v-8M-5 6h5" stroke="var(--pf-backdrop-detail, var(--pf-primary-accent))" strokeWidth="1.5" />
      </g>
    </svg>)}
  </div>
}
