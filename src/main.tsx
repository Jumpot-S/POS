import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App'
import Root from './Root'
import { ErrorBoundary } from './components/ui'
import './lib/install'
import { unlockAudio } from './lib/sound'
import './index.css'
import { applyTheme } from './lib/theme'

applyTheme()
void navigator.storage?.persist?.()
window.addEventListener('pointerdown', unlockAudio)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <HashRouter>
        <Root>
          <App />
        </Root>
      </HashRouter>
    </ErrorBoundary>
  </StrictMode>,
)
