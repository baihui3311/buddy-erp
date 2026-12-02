import React from 'react'
import { createRoot } from 'react-dom/client'
import './fde.css'
import { App } from './App'
import { SessionProvider } from './session'

const root = createRoot(document.getElementById('root')!)
root.render(
  <React.StrictMode>
    <div className="fde-root">
      <SessionProvider>
        <App />
      </SessionProvider>
    </div>
  </React.StrictMode>
)
