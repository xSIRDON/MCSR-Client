import React from 'react'
import ReactDOM from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import { HashRouter } from 'react-router-dom'
import { queryClient } from './lib/queryClient'
import { App } from './App'
import { CrashScreen } from './components/CrashScreen'
import './theme.css'

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <HashRouter>
        <CrashScreen>
          <App />
        </CrashScreen>
      </HashRouter>
    </QueryClientProvider>
  </React.StrictMode>
)
