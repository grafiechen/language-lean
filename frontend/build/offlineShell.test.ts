import { expect, it, vi } from 'vitest'
import { runInNewContext } from 'node:vm'
import { renderWorker } from './offlineShell'

it('离线检查能发现缺失文件，联网仅补齐清单中的公开资源', async () => {
  const { listeners, open } = worker()
  const put = vi.fn()
  open.mockResolvedValue({ keys: async () => [{url:'https://example.test/index.html'}], put })
  for (const repair of [false, true]) {
    const postMessage = vi.fn()
    let done: Promise<void> | undefined
    listeners.message({ data: {type:'check-study-shell',repair,url:'/api/private'}, ports:[{postMessage}],
      waitUntil: (p:Promise<void>) => {done=p} })
    await done
    expect(postMessage).toHaveBeenCalledWith(repair)
  }
  expect(put).toHaveBeenCalledTimes(1)
  expect(put.mock.calls[0][0].url).toBe('https://example.test/assets/app.js')
})

/** 在隔离 Worker 环境验证请求边界，避免私有 API 混入公共缓存。 */
function worker() {
  const listeners: Record<string, (event: unknown) => void> = {}
  const match = vi.fn().mockResolvedValue(new Response('static shell'))
  const put = vi.fn()
  const open = vi.fn().mockResolvedValue({ match, put })
  const fetch = vi.fn(async (request:Request) => request.url.endsWith('.js')
    ? new Response('app',{headers:{'content-type':'text/javascript'}})
    : new Response('<script src="/assets/app.js"></script>',{headers:{'content-type':'text/html'}}))
  runInNewContext(renderWorker('test', ['/index.html', '/assets/app.js']), {
    self: { location: { origin: 'https://example.test' }, clients: { claim: vi.fn() },skipWaiting:vi.fn(),
      addEventListener: (type: string, listener: (event: unknown) => void) => { listeners[type] = listener } },
    caches: { open, keys: vi.fn().mockResolvedValue([]), delete: vi.fn() }, URL, Request, Response, fetch, setTimeout:queueMicrotask,
  })
  return { listeners, match, open, put, fetch }
}
it('入口短暂 404 只重试该文件，其他资源不重复下载', async () => {
  const {listeners, fetch, put} = worker()
  fetch.mockResolvedValueOnce(new Response('missing',{status:404}))
  let done: Promise<void> | undefined
  listeners.install({waitUntil: (p:Promise<void>) => {done=p}})
  await done
  expect(fetch).toHaveBeenCalledTimes(3)
  expect(put).toHaveBeenCalledTimes(2)
})
it('旧入口与新清单不匹配时拒绝激活，不能把错误页作为脚本缓存', async () => {
  const {listeners, fetch, put} = worker()
  fetch.mockImplementation(async () => new Response('<script src="/assets/old.js"></script>',{headers:{'content-type':'text/html'}}))
  let done: Promise<void> | undefined
  listeners.install({waitUntil: (p:Promise<void>) => {done=p}})
  await expect(done).rejects.toThrow()
  expect(put).not.toHaveBeenCalled()
})
it('does not intercept authentication, private audio, mutations, external URLs or unknown files', () => {
  const { listeners, open } = worker()
  for (const request of [
    { method: 'GET', url: 'https://example.test/api/v1/auth/me', mode: 'navigate' },
    { method: 'GET', url: 'https://example.test/api/v1/audio/versions/private', mode: 'cors' },
    { method: 'POST', url: 'https://example.test/assets/app.js', mode: 'cors' },
    { method: 'GET', url: 'https://other.test/assets/app.js', mode: 'cors' },
    { method: 'GET', url: 'https://example.test/private.json', mode: 'cors' },
  ]) {
    const respondWith = vi.fn(); listeners.fetch({ request, respondWith }); expect(respondWith).not.toHaveBeenCalled()
  }
  expect(open).not.toHaveBeenCalled()
})
it('returns the same static shell for unvisited routes without caching personal navigation responses', async () => {
  const { listeners, match } = worker()
  let response: Promise<Response> | undefined
  listeners.fetch({ request: { method: 'GET', url: 'https://example.test/learning/private-book/review', mode: 'navigate' },
    respondWith: (result: Promise<Response>) => { response = result } })
  expect(await (await response!).text()).toBe('static shell')
  expect(match).toHaveBeenCalledWith('/index.html')
})

it('serves a redirected Cloudflare index for offline navigation while retaining its CSP headers', async () => {
  const { listeners, match } = worker()
  const cached = new Response('static shell', { headers: { 'Content-Security-Policy': "frame-ancestors 'none'", 'Content-Type': 'text/html' } })
  Object.defineProperty(cached, 'redirected', { value: true })
  match.mockResolvedValue(cached)
  let response: Promise<Response> | undefined
  listeners.fetch({ request: { method: 'GET', url: 'https://example.test/login', mode: 'navigate', redirect: 'manual' },
    respondWith: (result: Promise<Response>) => { response = result } })
  const result = await response!
  expect(result.redirected).toBe(false)
  expect(result.headers.get('Content-Security-Policy')).toBe("frame-ancestors 'none'")
  expect(await result.text()).toBe('static shell')
})
