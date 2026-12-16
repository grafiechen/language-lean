let registration: Promise<ServiceWorkerRegistration> | undefined
/** 询问当前活动版本，避免把已注册但缓存被清理的页面误报为可离线启动。 */
export async function checkStudyShell(repair: boolean): Promise<boolean> {
  if (!('serviceWorker' in navigator)) return false
  if (!navigator.serviceWorker.controller) await requireOfflineShell()
  const worker = navigator.serviceWorker.controller
  if (!worker) return false
  const channel = new MessageChannel()
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(false), repair ? 30000 : 5000)
      channel.port1.onmessage = e => resolve(e.data === true)
      worker.postMessage({ type: 'check-study-shell', repair }, [channel.port2])
    })
  } finally {
    if (timer) clearTimeout(timer)
    channel.port1.close()
  }
}
/** 仅生产构建注册静态应用壳；不影响开发热更新。 */
export function registerOfflineShell(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  registration = installShell()
  void registration.catch(() => undefined)
}
async function installShell() {
  return navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
}

/** 首次安装时 ready 可能先于 clients.claim()，需要等当前页面也受控。 */
async function waitForControl(workers: ServiceWorkerContainer, signal: AbortSignal) {
  if (workers.controller) return
  await new Promise<void>((resolve, reject) => {
    const check = () => { if (workers.controller) resolve() }
    workers.addEventListener('controllerchange', check, { signal })
    signal.addEventListener('abort', () => reject(new Error('离线安装超时')), { once: true })
    check()
  })
}

/** 首次联网失败或缓存安装中断时，合并并发检查并允许一次重新注册。 */
let checkingShell: Promise<void> | undefined
async function ensureControl() {
  const workers = navigator.serviceWorker
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), 45000)
  try {
    const controlled = waitForControl(workers, stop.signal)
    const install = async () => {
      try {
        const current = await registration
        if (current?.waiting || current?.active) return
        const worker = current?.installing
        if (worker) {
          const installed = await new Promise<boolean>(resolve => {
            const changed = () => {
              if (worker.state === 'redundant' || worker.state === 'activated') resolve(worker.state === 'activated')
            }
            worker.addEventListener('statechange', changed, { signal: stop.signal })
            changed()
          })
          if (installed) return
        }
      } catch {
        // 页面启动时断网，用户重新检查时再尝试安装。
      }
      if (!navigator.onLine) throw new Error('请联网准备离线启动文件')
      if (!stop.signal.aborted && !workers.controller) {
        registration = installShell()
        await registration
      }
    }
    await Promise.race([controlled, install().then(() => controlled)])
  } finally {
    clearTimeout(timer)
    stop.abort()
  }
}
/** 完成离线准备前必须确认应用壳安装，超时不能误报已就绪。 */
export async function requireOfflineShell(): Promise<void> {
  if (!registration) throw new Error('当前运行模式不支持离线启动，请在生产预览或 HTTPS 部署中准备。')
  if (navigator.serviceWorker.controller) return
  checkingShell ??= ensureControl().finally(() => { checkingShell = undefined })
  return checkingShell
}
