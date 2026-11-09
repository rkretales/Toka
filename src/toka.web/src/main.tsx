// Only the Latin faces block the first paint: Latin and Latin Extended (for ō) are a few small
// @font-face rules. The Japanese faces are hundreds of unicode-range rules, so their CSS loads
// after the first render (japaneseFonts below); until then the 灯花 mark uses a system face.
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
import { applyStoredTheme } from './app/theme'

applyStoredTheme()

const queryClient = createQueryClient()
const router = createAppRouter({ queryClient })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App router={router} queryClient={queryClient} />
  </StrictMode>,
)

void import('./styles/japaneseFonts')
