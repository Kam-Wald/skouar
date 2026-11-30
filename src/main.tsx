import React from 'react'
import ReactDOM from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App'
import { applyTheme, getTheme } from './shared/ThemeButton'
import './fonts.css'
import './styles/01-base.css'
import './styles/02-launcher.css'
import './styles/03-shell.css'
import './styles/04-unvez.css'
import './styles/05-fichorama.css'
import './styles/06-racine.css'
import './styles/07-marge.css'
import './styles/08-kod.css'
import './styles/09-taol.css'
import './styles/10-cockpit.css'
import './styles/11-skrid.css'
import './styles/12-suricate.css'
import './styles/13-skeud.css'

applyTheme(getTheme())

const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null
const onSystemTheme = () => applyTheme(getTheme())
if (mq) {
  if (mq.addEventListener) mq.addEventListener('change', onSystemTheme)
  else mq.addListener(onSystemTheme)
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </React.StrictMode>
)

requestAnimationFrame(() => document.getElementById('boot')?.remove())
