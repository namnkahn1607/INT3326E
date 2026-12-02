export function watchDriverResume(refresh: () => void) {
  const refreshWhenVisible = () => {
    if (document.visibilityState === 'visible') refresh()
  }
  const restorePage = (event: PageTransitionEvent) => {
    if (event.persisted) refreshWhenVisible()
  }
  document.addEventListener('visibilitychange', refreshWhenVisible)
  window.addEventListener('focus', refreshWhenVisible)
  window.addEventListener('online', refreshWhenVisible)
  window.addEventListener('pageshow', restorePage)
  return () => {
    document.removeEventListener('visibilitychange', refreshWhenVisible)
    window.removeEventListener('focus', refreshWhenVisible)
    window.removeEventListener('online', refreshWhenVisible)
    window.removeEventListener('pageshow', restorePage)
  }
}
