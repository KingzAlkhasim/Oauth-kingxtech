import { StrictMode } from 'react'
import { API_BASE } from './lib/apiBase'
import { createRoot } from 'react-dom/client'
import './index.css'
import { initTheme } from './lib/theme.js'
initTheme()
import './lib/webmcp.js'
import App from './App.jsx'
import { AUTH_HOST, dashboardEnabled } from './lib/hosts.js'

// KingxTech PWA + legacy API bridge. One service worker owns the root scope.
// The sign-in address (auth.) is not an app to install, so it gets no manifest and no new service worker.
const onSignInHost = dashboardEnabled && window.location.hostname === AUTH_HOST
if (!onSignInHost) {
  const link = document.createElement('link')
  link.rel = 'manifest'
  link.href = '/manifest.webmanifest'
  document.head.appendChild(link)
}
if ('serviceWorker' in navigator && !onSignInHost) {
  const api = encodeURIComponent(API_BASE)
  navigator.serviceWorker.register(`/sw.js?api=${api}`, { updateViaCache: 'none' }).catch(() => {})
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
