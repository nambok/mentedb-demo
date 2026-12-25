/** The demo pages, each loaded when it is opened, or a moment before: as soon as
 *  somebody points at it. */
export const DEMOS = {
  '/chat': () => import('./Chat'),
  '/graph': () => import('./GraphExplorer'),
  '/agent-files': () => import('./AgentFiles'),
  '/two-people': () => import('./TwoPeople'),
  '/long-conversation': () => import('./LongConversation'),
}

/** For a link to a demo. A failed look ahead is no trouble: opening it asks again. */
export const loadSoon = (path: keyof typeof DEMOS) => {
  const load = () => void DEMOS[path]().catch(() => {})
  return { onPointerEnter: load, onFocus: load, onTouchStart: load }
}
