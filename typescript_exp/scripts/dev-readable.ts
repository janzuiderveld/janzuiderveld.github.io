import type { Plugin } from 'vite'
import { readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { existsSync, readFileSync } from 'node:fs'

const mime: Record<string, string> = {
  html: 'text/html', md: 'text/markdown', txt: 'text/plain',
  json: 'application/json', xml: 'application/xml',
}
function pathAndQuery(url = '') {
  const [path] = url.split('?', 1)
  return { path, query: url.slice(path.length) }
}

type Edition = Map<string, string>
const documents = new Map([
  ['/docs/Jan_Thesis_MMu.pdf', '../docs/Jan_Thesis_MMu.pdf'],
  ['/docs/jzuiderveld_CV.pdf', 'src/assets/Jan-Zuiderveld-CV.pdf'],
])

// Keep normal Vite handling for the React app and public assets. Generated
// documents bypass the SPA fallback and stay JavaScript-free even in dev.
export function devReadable(): Plugin {
  let load: () => Promise<Edition>
  return {
    name: 'warana-readable',
    apply: 'serve',
    configureServer(server) {
      const { root } = server.config
      const generate = async (): Promise<Edition> => {
        const { renderEdition } = await server.ssrLoadModule('/scripts/build-readable.mjs')
        const home = await readFile(join(root, 'index.html'), 'utf8')
        const robots = await readFile(join(root, 'public/robots.txt'), 'utf8').catch(error => {
          if (error.code === 'ENOENT') return ''
          throw error
        })
        const media = (path: string) => '/src/assets/' + path.split('/').map(encodeURIComponent).join('/')
        return (await renderEdition({home, robots, media})).files
      }
      let pending: Promise<Edition> | undefined
      load = () => pending ??= generate()
      const sitePages = JSON.parse(readFileSync(join(root, 'src/assets/site-pages.json'), 'utf8'))
      const animated = new Set([...sitePages.pages, ...Object.keys(sitePages.aliases)])
      server.middlewares.use((req, _res, next) => {
        // Every page of the animated site is the same document in development.
        const {path, query} = pathAndQuery(req.url)
        if (path !== '/' && animated.has(path.replace(/\/$/, ''))) req.url = '/' + query
        next()
      })
      server.watcher.on('all', (_, path) => {
        if (/\.(txt|json|csv|mjs|html|pdf)$/.test(path)) pending = undefined
      })
      server.middlewares.use(async (req, res, next) => {
        const {path, query} = pathAndQuery(req.url)
        const document = documents.get(path)
        if (!path || (!document && !/^\/(?:read(?:\/|$)|(?:llms(?:-full)?\.txt|sitemap\.xml|robots\.txt)$)/.test(path))) return next()
        if (req.method !== 'GET' && req.method !== 'HEAD') return next()
        try {
          res.setHeader('Cache-Control', 'no-store')
          if (document) {
            res.setHeader('Content-Type', 'application/pdf')
            return res.end(await readFile(join(root, document)))
          }
          const files = await load()
          if (!path.endsWith('/') && files.has(path.slice(1) + '/index.html')) {
            res.writeHead(301, {Location: path + '/' + query})
            return res.end()
          }
          const key = path.slice(1) + (path.endsWith('/') ? 'index.html' : '')
          const content = files.get(key)
          if (content === undefined) {
            res.writeHead(404, {'Content-Type': 'text/plain; charset=utf-8'})
            return res.end('Page not found.')
          }
          res.setHeader('Content-Type', mime[key.split('.').pop()!] + '; charset=utf-8')
          res.end(content)
        } catch (error) {
          next(error)
        }
      })
    },
    configurePreviewServer(server) {
      const out = resolve(server.config.root, server.config.build.outDir)
      // The preview should follow Pages directory redirects, including the
      // slash that keeps each page's relative index.md link in its own folder.
      server.middlewares.use((req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') return next()
        const {path, query} = pathAndQuery(req.url)
        if (!/^\/read(?:\/[a-z0-9-]+)*$/.test(path) || !existsSync(join(out, path, 'index.html'))) return next()
        res.writeHead(301, {Location: path + '/' + query})
        res.end()
      })
      // Vite resolves directories to HTML before this hook. Leave existing
      // HTML for its index middleware and use the actual release 404 elsewhere.
      return () => {
        server.middlewares.use(async (req, res, next) => {
          if (req.method !== 'GET' && req.method !== 'HEAD') return next()
          const {path} = pathAndQuery(req.url)
          if (/^\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.html$/.test(path) && existsSync(join(out, path))) return next()
          try {
            const errorPage = await readFile(join(out, '404.html'))
            res.writeHead(404, {'Content-Type': 'text/html; charset=utf-8'})
            res.end(errorPage)
          } catch (error) {
            next(error)
          }
        })
      }
    },
    transformIndexHtml: {
      order: 'pre',
      async handler(html, ctx) {
        if (ctx.path !== '/index.html' && ctx.path !== '/') return html
        return (await load()).get('index.html') || html
      },
    },
  }
}
