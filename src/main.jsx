import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { UPDATE_READY_EVENT } from './components/common/UpdateBanner.jsx'

// Shops keep the POS open for days, so look for a new deploy hourly and whenever the
// tab comes back into view.
const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000

const registerServiceWorker = async () => {
  // A page that already had a worker is running the old version once a new one takes over.
  const hadController = Boolean(navigator.serviceWorker.controller)
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) window.dispatchEvent(new Event(UPDATE_READY_EVENT))
  })

  const registration = await navigator.serviceWorker.register('./sw.js')
  const checkForUpdate = () => registration.update().catch(() => undefined)
  setInterval(checkForUpdate, UPDATE_CHECK_INTERVAL_MS)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkForUpdate()
  })

  // Ask the browser not to evict offline sales and the sync outbox under storage pressure.
  await navigator.storage?.persist?.()
}

if (typeof window !== 'undefined' && 'serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    registerServiceWorker().catch((err) => console.warn('Offline support is unavailable:', err))
  })
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
