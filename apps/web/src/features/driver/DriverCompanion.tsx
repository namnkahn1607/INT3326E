import { useEffect, useState } from 'react'
import greetingScene from './companion/greeting.webp'
import deliveryScene from './companion/delivery.webp'
import nightScene from './companion/night.webp'
import { watchDriverResume } from './driver-resume'
import type { DriverTodayState } from './useDriverToday'

const scenes = { greeting: greetingScene, delivery: deliveryScene, night: nightScene }

function timeOfDay() {
  const hour = new Date().getHours()
  if (hour < 5 || hour >= 18) return 'tối'
  return hour < 12 ? 'sáng' : 'chiều'
}

export function DriverCompanion({ name, account, groups }: {
  name: string
  account: string
  groups: DriverTodayState['groups']
}) {
  const [period, setPeriod] = useState(timeOfDay)

  useEffect(() => {
    const update = () => setPeriod(timeOfDay())
    const stopWatching = watchDriverResume(update)
    const timer = window.setInterval(update, 60_000)
    return () => { stopWatching(); window.clearInterval(timer) }
  }, [])

  const delivering = groups?.delivering.length ?? 0
  const awaitingPickup = groups?.awaitingPickup.length ?? 0
  const scene = period === 'tối' ? 'night' : delivering > 0 ? 'delivery' : 'greeting'

  return <section className="driver-welcome" data-scene={scene} aria-labelledby="driver-title">
    <div className="driver-welcome-copy">
      <h1 id="driver-title">Xin chào, {name}</h1>
      <p className="driver-welcome-account">{account} · Tài xế</p>
    </div>
    <div className="driver-companion-scene">
      <img key={scene} src={scenes[scene]} width={720} height={540} alt="" />
    </div>
    <div className="driver-companion-message">
      <p className="driver-companion-name">Thỏ Giao Hàng</p>
      <p role="status">
        <strong>Chào buổi {period}!</strong>{' '}
        {delivering > 0 && `Bạn đang giao ${delivering} đơn. `}
        {awaitingPickup > 0 && `Bạn còn ${awaitingPickup} đơn chờ lấy. `}
        {groups && delivering === 0 && awaitingPickup === 0 && 'Hiện chưa có đơn cần xử lý.'}
      </p>
      {delivering > 0 && <p className="driver-companion-reminder">Đi đường an toàn nhé bạn!</p>}
    </div>
  </section>
}
