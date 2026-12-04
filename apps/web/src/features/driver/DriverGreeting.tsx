import { useEffect, useState } from 'react'
import { watchDriverResume } from './driver-resume'

function timeOfDay() {
  const hour = new Date().getHours()
  if (hour < 5 || hour >= 18) return 'tối'
  return hour < 12 ? 'sáng' : 'chiều'
}

export function DriverGreeting({ name }: { name: string }) {
  const [period, setPeriod] = useState(timeOfDay)

  useEffect(() => {
    const update = () => setPeriod(timeOfDay())
    const stopWatching = watchDriverResume(update)
    const timer = window.setInterval(update, 60_000)
    return () => { stopWatching(); window.clearInterval(timer) }
  }, [])

  return <h1 className="driver-page-heading">Chào buổi {period}, {name}</h1>
}
