// Only the Latin faces block the first paint: Latin and Latin Extended (for ō) are a few small
// @font-face rules. The Japanese faces are hundreds of unicode-range rules, so on an English page
// their CSS loads after the first render (the 灯花 mark falls back to the system's Mincho for a
// moment); a Japanese page waits for them, as it is set in them throughout.
import '@fontsource/spectral/latin-300.css'
import '@fontsource/spectral/latin-ext-300.css'
import '@fontsource/spectral/latin-400.css'
import '@fontsource/spectral/latin-ext-400.css'
import '@fontsource/spectral/latin-500.css'
import '@fontsource/spectral/latin-ext-500.css'
import '@fontsource/ibm-plex-sans/latin-400.css'
import '@fontsource/ibm-plex-sans/latin-ext-400.css'
import '@fontsource/ibm-plex-sans/latin-500.css'
import '@fontsource/ibm-plex-sans/latin-ext-500.css'
import '@fontsource/ibm-plex-sans/latin-600.css'
import '@fontsource/ibm-plex-sans/latin-ext-600.css'
import './styles/index.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import { createQueryClient } from './app/queryClient'
import { createAppRouter } from './app/router'
import i18n from './app/i18n'
import { applyStoredTheme } from './app/theme'

applyStoredTheme()

const queryClient = createQueryClient()
const router = createAppRouter({ queryClient })

const japaneseFonts = import('./styles/japaneseFonts')

function render() {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App router={router} queryClient={queryClient} />
    </StrictMode>,
  )
}

if (i18n.language === 'ja') {
  // A slow network should not hold the page back for long: render after the fonts, or 1.5s.
  void Promise.race([japaneseFonts, new Promise((resolve) => setTimeout(resolve, 1500))]).finally(render)
} else {
  render()
}
