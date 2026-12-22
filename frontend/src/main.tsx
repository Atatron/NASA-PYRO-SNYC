import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { showTheme, useApp } from './state'

showTheme(useApp.getState().theme) // before the first render: charts read the colours of the page

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
