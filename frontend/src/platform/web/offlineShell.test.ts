import { afterEach, expect, it, vi } from 'vitest'

async function setup() {
  vi.resetModules()
  vi.stubEnv('PROD', true)
  const workers = Object.assign(new EventTarget(), {
    register: vi.fn(), controller: null as object | null,
  })
  vi.stubGlobal('navigator', { serviceWorker: workers, onLine: true })
  const api = await import('./offlineShell')
  return { workers, ...api }
}
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

it('首次注册失败后并发检查只重试一次，页面受控前不报成功', async () => {
  const { workers, registerOfflineShell, requireOfflineShell } = await setup()
  workers.register.mockRejectedValueOnce(Error('offline')).mockResolvedValue({ active: {} })
  registerOfflineShell()
  const done = vi.fn()
  const checked = Promise.all([requireOfflineShell(), requireOfflineShell()]).then(done)
  await vi.waitFor(() => expect(workers.register).toHaveBeenCalledTimes(2))
  expect(done).not.toHaveBeenCalled()
  workers.controller = {}
  workers.dispatchEvent(new Event('controllerchange'))
  await checked
  expect(done).toHaveBeenCalledOnce()
})

it('首次安装中断自动重新注册', async () => {
  const { workers, registerOfflineShell, requireOfflineShell } = await setup()
  const installing = Object.assign(new EventTarget(), { state: 'installing' })
  workers.register.mockResolvedValueOnce({ installing }).mockResolvedValue({ active: {} })
  registerOfflineShell()
  const checked = requireOfflineShell()
  await new Promise(resolve => setTimeout(resolve, 0))
  installing.state = 'redundant'
  installing.dispatchEvent(new Event('statechange'))
  await vi.waitFor(() => expect(workers.register).toHaveBeenCalledTimes(2))
  workers.controller = {}
  workers.dispatchEvent(new Event('controllerchange'))
  await checked
})

it('注册挂起也有超时，之后页面接管仍可重新检查', async () => {
  const { workers, registerOfflineShell, requireOfflineShell } = await setup()
  vi.useFakeTimers()
  workers.register.mockReturnValue(new Promise(() => {}))
  registerOfflineShell()
  const timeout = expect(requireOfflineShell()).rejects.toThrow('超时')
  await vi.advanceTimersByTimeAsync(45000)
  await timeout
  workers.controller = {}
  await requireOfflineShell()
})
