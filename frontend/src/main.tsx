import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { App } from './app/App'
import { FramedKycReturn } from './features/onboarding/components/FramedKycReturn'
import { isFramedKycReturn } from './features/onboarding/didit'

createRoot(document.getElementById('root')!).render(
  <StrictMode>{isFramedKycReturn() ? <FramedKycReturn /> : <App />}</StrictMode>,
)
