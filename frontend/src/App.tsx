import { Suspense, lazy, useEffect } from 'react'
import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom'
import Landing from './pages/Landing'
import { NOT_FOUND_TITLE, TITLES } from './data/titles'

// Explicit GA4 page_view per SPA route change, so /chat and /graph views are
// tracked regardless of the property's Enhanced Measurement setting.
declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void
  }
}
function RouteTracker() {
  const location = useLocation()
  useEffect(() => {
    document.title = TITLES[location.pathname.replace(/(.)\/$/, '$1')] ?? NOT_FOUND_TITLE
    window.gtag?.('event', 'page_view', {
      page_path: location.pathname + location.search,
      page_location: window.location.href,
    })
  }, [location])
  return null
}

// Lazy routes: the landing stays featherweight; a demo only loads when someone
// opens it.
const Chat = lazy(() => import('./pages/Chat'))
const GraphExplorer = lazy(() => import('./pages/GraphExplorer'))
const AgentFiles = lazy(() => import('./pages/AgentFiles'))
const TwoPeople = lazy(() => import('./pages/TwoPeople'))
const LongConversation = lazy(() => import('./pages/LongConversation'))

function PageLoader() {
  return (
    <div role="status" aria-label="Loading the demo" className="flex h-screen items-center justify-center bg-zinc-950">
      <div className="h-6 w-6 motion-safe:animate-spin rounded-full border-2 border-zinc-700 border-t-emerald-500" />
    </div>
  )
}

function App() {
  return (
    <BrowserRouter>
      <RouteTracker />
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/chat" element={<Chat />} />
          <Route path="/graph" element={<GraphExplorer />} />
          <Route path="/agent-files" element={<AgentFiles />} />
          <Route path="/two-people" element={<TwoPeople />} />
          <Route path="/long-conversation" element={<LongConversation />} />
          <Route path="*" element={<Landing />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  )
}

export default App
