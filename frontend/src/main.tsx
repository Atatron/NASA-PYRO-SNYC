import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { keepAddress } from './address'
import { Boundary } from './components/Boundary'
import { keepPrintable } from './print'
import { useApp } from './state'

const { page, surface } = useApp.getState()
if (page === 'story' || (page === 'explore' && surface === 'globe')) void import('./stage/engine').catch(() => { /* asked for again, and reported, where it is needed */ })

keepAddress()
keepPrintable()
createRoot(document.getElementById('root')!).render(<StrictMode><Boundary waiting={null}><App /></Boundary></StrictMode>)
