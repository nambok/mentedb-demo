import { readFileSync } from 'node:fs'
import type { Plugin } from 'vite'

// What search engines and AI assistants read. They ask for a page and often do
// not run its JavaScript, so the build writes one HTML file per page, with its
// own title and a short text that React replaces when it starts.
//
// A page is written as soon as its route is in src/App.tsx, and a route without
// an entry here stops the build.

const SITE = 'https://demo.mentedb.com'

interface Page {
  path: string
  /** The file in src/pages, so the browser can fetch it early. */
  file: string
  /** Its name in lists. */
  name: string
  title: string
  description: string
  heading: string
  text: string[]
  links: Array<[text: string, url: string]>
}

const PAGES: Page[] = [
  {
    path: '/',
    file: 'Landing',
    name: 'All demos',
    title: 'Live Demos of AI Agent Memory | MenteDB',
    description:
      'Try memory for AI agents in your browser, with no account: chat with and without memory, a live knowledge graph, agent files, and two people with one agent.',
    heading: 'Watch an AI actually remember',
    text: [
      'MenteDB is an open source memory database for AI agents. These demos run on the real engine, live, and need no account. Demo memories are kept for about 3 hours.',
    ],
    links: [
      ['What MenteDB is', 'https://mentedb.com'],
      ['Docs', 'https://mentedb.com/docs'],
      ['Source code', 'https://github.com/nambok/mentedb'],
    ],
  },
  {
    path: '/chat',
    file: 'Chat',
    name: 'Memory Chat',
    title: 'AI Chat with and without Memory, Side by Side | MenteDB',
    description:
      'Send one message to the same model twice, once with memory and once without. Start a new conversation and see what each still knows. Live, with no account.',
    heading: 'The same chat with and without memory',
    text: [
      'Every message goes to the same model twice. One side gets the memories that MenteDB finds for it, the other side gets only the conversation. Beside the answers you see which memories were recalled, and which new facts were saved.',
      'Tell it about your project, start a new conversation, and ask what it knows about you. The chat is cleared and the memories stay. Then correct a fact and see which older one it replaces.',
    ],
    links: [
      ['How one call per turn works', 'https://mentedb.com/docs/agent-loop'],
      ['Give your own agent long term memory', 'https://mentedb.com/blog/how-to-give-an-ai-agent-long-term-memory'],
    ],
  },
  {
    path: '/graph',
    file: 'GraphExplorer',
    name: 'Graph Explorer',
    title: 'Live Knowledge Graph for AI Memory | MenteDB Demo',
    description:
      'Type a sentence and watch it break into facts, join a knowledge graph that all visitors share, and bring related memories back. Live on the real engine.',
    heading: 'Watch text become a knowledge graph',
    text: [
      'Type anything. The engine takes the facts out of your words, saves them as memories, and links them to what the graph already knows. When a new fact goes against an older one, you see both.',
      'All visitors share this graph, so do not type anything private. Memories are removed after about 3 hours.',
    ],
    links: [['Memory types and links in the docs', 'https://mentedb.com/docs/memory-graph']],
  },
  {
    path: '/agent-files',
    file: 'AgentFiles',
    name: 'Agent Files',
    title: 'Turn an AGENTS.md or CLAUDE.md into Memory | MenteDB Demo',
    description:
      'Pick a real public AGENTS.md or paste your own, give the agent a task, and see the few rules that fit it, with the tokens they take next to the whole file.',
    heading: 'Stop carrying your AGENTS.md on every turn',
    text: [
      'An instruction file is usually sent whole on every turn. Here it is read into MenteDB once. Then you give the agent a task, and only the rules that fit the task are sent.',
      'Pick the public file of OpenAI codex, Kiali or Temporal, or paste a CLAUDE.md, AGENTS.md or .cursorrules of your own, up to 200 KB.',
    ],
    links: [
      ['The measurements', 'https://mentedb.com/blog/infinite-context-window-for-ai-with-memory'],
      ['Agent files in the docs', 'https://mentedb.com/docs/agent-files'],
    ],
  },
  {
    path: '/two-people',
    file: 'TwoPeople',
    name: 'Two People, One Agent',
    title: 'One AI Agent, Separate Memory for Each User | MenteDB Demo',
    description:
      "Maya and Tom talk to the same agent. Each gets only their own memories back, never the other's, and both know what is shared. Try it live, with no account.",
    heading: 'Two people, one agent',
    text: [
      'Maya and Tom talk to the same agent. What each of them says is saved for them alone. The agent sees one message at a time and no chat history, so all it knows about them comes from memory.',
      'Ask it about Tom as Maya, and see which memories it received. Then share a fact with both.',
    ],
    links: [['How users are kept apart', 'https://mentedb.com/docs/isolation']],
  },
  {
    path: '/long-conversation',
    file: 'LongConversation',
    name: 'One Long Conversation',
    title: 'A Long Conversation with and without Memory | MenteDB Demo',
    description:
      'Six weeks with one agent. Ask about it and compare two answers from the same model, one sent the whole conversation and one sent only the memories that fit.',
    heading: 'One long conversation, with and without MenteDB',
    text: [
      'A model remembers nothing by itself, so without a memory the whole conversation is sent again with every message. With MenteDB only the memories that fit the message are sent, and the last few messages.',
      'Ask a question about a made up project of six weeks, and compare both answers with their tokens, cost and time. Then start a new conversation and ask again.',
    ],
    links: [['Long context, RAG or memory', 'https://mentedb.com/blog/long-context-rag-or-memory']],
  },
]

const NOT_FOUND: Page = {
  ...PAGES[0],
  title: 'Page Not Found | MenteDB Demos',
  text: ['There is no page at this address. These are the demos:'],
}

const url = (path: string) => SITE + (path === '/' ? '' : path)
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')

function structuredData(page: Page) {
  const app = {
    '@type': 'WebApplication',
    name: page.path === '/' ? 'MenteDB Demos' : `MenteDB Demo: ${page.name}`,
    description: page.description,
    url: url(page.path),
    applicationCategory: 'DeveloperApplication',
    operatingSystem: 'Web',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    creator: { '@type': 'Organization', '@id': 'https://mentedb.com/#organization', name: 'MenteDB', url: 'https://mentedb.com' },
  }
  const trail = {
    '@type': 'BreadcrumbList',
    itemListElement: [PAGES[0], page].map((p, i) => ({ '@type': 'ListItem', position: i + 1, name: p.name, item: url(p.path) })),
  }
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': page.path === '/' ? [app] : [app, trail] })
}

function head(page: Page, script?: string) {
  const [title, description] = [esc(page.title), esc(page.description)]
  if (page === NOT_FOUND) return `<title>${title}</title>\n    <meta name="robots" content="noindex" />`
  const lines = [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}" />`,
    `<link rel="canonical" href="${url(page.path)}" />`,
    `<meta property="og:url" content="${url(page.path)}" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta name="twitter:title" content="${title}" />`,
    `<meta name="twitter:description" content="${description}" />`,
    `<script type="application/ld+json">${structuredData(page)}</script>`,
  ]
  if (script) lines.push(`<link rel="modulepreload" crossorigin href="/${script}" />`)
  return lines.join('\n    ')
}

function body(page: Page, live: Page[]) {
  const link = (text: string, href: string) => `<a class="text-emerald-400 hover:underline" href="${href}">${esc(text)}</a>`
  const others = live.filter((p) => p.path !== '/' && p !== page)
  return `<div class="min-h-screen bg-zinc-950 text-zinc-100">
      <main class="mx-auto max-w-3xl px-4 py-20">
        <h1 class="text-3xl font-bold tracking-tight">${esc(page.heading)}</h1>
        ${page.text.map((t) => `<p class="mt-3 text-zinc-400">${esc(t)}</p>`).join('\n        ')}
        <ul class="mt-6 space-y-2 text-sm text-zinc-400">
          ${others.map((p) => `<li>${link(p.name, p.path)}: ${esc(p.description)}</li>`).join('\n          ')}
        </ul>
        <p class="mt-6 flex flex-wrap gap-4 text-sm">${[...(page.path === '/' ? [] : [['All demos', '/'] as const]), ...page.links].map(([t, u]) => link(t, u)).join(' ')}</p>
      </main>
    </div>`
}

function llms(live: Page[]) {
  return `# MenteDB demos

> Live demos of MenteDB, an open source memory database for AI agents. They run on the real engine in the browser and need no account.

The answers come from Amazon Nova Lite. Demo memories are kept for about 3 hours, and the graph is shared by all visitors.

${live.filter((p) => p.path !== '/').map((p) => `- [${p.name}](${url(p.path)}): ${p.description}`).join('\n')}

## More

- [MenteDB for AI assistants](https://mentedb.com/llms.txt): what it is, how to install it, and all the docs as Markdown
- [Source code of the demos](https://github.com/nambok/mentedb-demo)
`
}

export function pages(): Plugin {
  const routes = [...readFileSync(new URL('./src/App.tsx', import.meta.url), 'utf8').matchAll(/path="(\/[^"]*)"/g)].map((m) => m[1])
  const unknown = routes.filter((r) => !PAGES.some((p) => p.path === r))
  if (unknown.length) throw new Error(`Add ${unknown.join(', ')} to PAGES in frontend/pages.ts`)
  const live = PAGES.filter((p) => routes.includes(p.path))
  const fill = (html: string, page: Page, script?: string) =>
    html.replace('<!--page-head-->', () => head(page, script)).replace('<!--page-text-->', () => body(page, live))

  return {
    name: 'pages',
    enforce: 'post',
    transformIndexHtml(html, ctx) {
      if (!ctx.server) return html
      const path = (ctx.originalUrl ?? '/').split('?')[0]
      return fill(html, live.find((p) => p.path === path) ?? NOT_FOUND)
    },
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const index = bundle['index.html']
        if (index?.type !== 'asset') throw new Error('No index.html in the build')
        const template = String(index.source)
        if (!template.includes('<!--page-head-->') || !template.includes('<!--page-text-->')) {
          throw new Error('index.html has lost its marks for the page')
        }
        const chunks = Object.values(bundle).filter((c) => c.type === 'chunk')
        const emit = (fileName: string, source: string) => this.emitFile({ type: 'asset', fileName, source })
        for (const page of live) {
          const script = chunks.find((c) => c.isDynamicEntry && c.facadeModuleId?.endsWith(`/src/pages/${page.file}.tsx`))
          const html = fill(template, page, script?.fileName)
          if (page.path === '/') index.source = html
          else emit(`${page.path.slice(1)}.html`, html)
        }
        emit('404.html', fill(template, NOT_FOUND))
        emit('robots.txt', `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${SITE}/sitemap.xml\n`)
        emit(
          'sitemap.xml',
          `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${live
            .map((p) => `<url><loc>${url(p.path)}</loc></url>`)
            .join('\n')}\n</urlset>\n`,
        )
        emit('llms.txt', llms(live))
      },
    },
  }
}
