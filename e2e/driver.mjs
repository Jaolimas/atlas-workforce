/** Conduz o aplicativo real pelo protocolo de depuração do Chromium, sem dependências. */
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
const wait = ms => new Promise(r => setTimeout(r, ms))
export async function launch({ data, port = 9333, inspect, exe, width = 1440, height = 900, env = {}, semConta = false }) {
  mkdirSync(data, { recursive: true })
  const bin = exe ?? createRequire(import.meta.url)('electron'), root = resolve(import.meta.dirname, '..')
  const child = spawn(bin, [...(inspect ? [`--inspect=${inspect}`] : []), ...(exe ? [] : [root]), `--remote-debugging-port=${port}`, '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'], { env: { ...process.env, ATLAS_DATA_DIR: resolve(data), ELECTRON_RUN_AS_NODE: undefined, ...env }, stdio: ['ignore', 'pipe', 'pipe'] })
  let out = ''; child.stdout.on('data', d => (out += d)); child.stderr.on('data', d => (out += d))
  let page; for (let i = 0; i < 100 && !page; i++) { await wait(200); try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page' && t.url.startsWith('atlas:')) } catch {} }
  if (!page) throw new Error('O aplicativo não abriu: ' + out.slice(-800))
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j })
  let n = 0; const pend = new Map(), errors = []
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) { const p = pend.get(d.id); pend.delete(d.id); d.error ? p[1](new Error(d.error.message)) : p[0](d.result) } else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text); else if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') errors.push(d.params.entry.text); else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push(d.params.args.map(a => a.value ?? a.description).join(' ')) }
  const cmd = (method, params = {}) => new Promise((r, j) => { const id = ++n; pend.set(id, [r, j]); ws.send(JSON.stringify({ id, method, params })) })
  await cmd('Runtime.enable'); await cmd('Log.enable'); await cmd('Page.enable')
  if (width) await cmd('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  const ev = async code => { const r = await cmd('Runtime.evaluate', { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? 'erro'); return r.result.value }
  const app = {
    child, errors, cmd, ev, wait, log: () => out,
    shot: async file => { const r = await cmd('Page.captureScreenshot', { format: file.endsWith('jpg') ? 'jpeg' : 'png', ...(file.endsWith('jpg') ? { quality: 88 } : {}) }); writeFileSync(file, Buffer.from(r.data, 'base64')) },
    mouse: async (type, x, y, o = {}) => cmd('Input.dispatchMouseEvent', { type, x, y, button: 'none', ...o }),
    clickAt: async (x, y, button = 'left') => { await app.mouse('mouseMoved', x, y); await app.mouse('mousePressed', x, y, { button, clickCount: 1 }); await app.mouse('mouseReleased', x, y, { button, clickCount: 1 }) },
    /** Clica de verdade no elemento que contém o texto (ou seletor css=). */
    click: async (what, t = 8000) => {
      const q = JSON.stringify(what); let p
      for (const end = Date.now() + t; Date.now() < end; await wait(120)) { p = await ev(`const w=${q};const l=w.startsWith('css=')?[...document.querySelectorAll(w.slice(4))]:[...document.querySelectorAll('button,summary,label,a')].filter(e=>(e.innerText||'').includes(w)||e.getAttribute('aria-label')===w);const on=l.filter(e=>e.offsetParent!==null&&!e.disabled),e=on.find(e=>e.getAttribute('aria-label')===w||(e.innerText||'').trim()===w)??on[0];if(!e)return null;e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}`); if (p) break }
      if (!p) throw new Error(`Não encontrei "${what}"`)
      await app.clickAt(p.x, p.y); await wait(150)
    },
    key: async (key, code = key, mod = 0, vk = key.length === 1 ? key.toUpperCase().charCodeAt(0) : { Escape: 27, Enter: 13, PageUp: 33, PageDown: 34 }[key]) => { const o = { key, code, modifiers: mod, windowsVirtualKeyCode: vk }; await cmd('Input.dispatchKeyEvent', { type: key.length === 1 && !mod ? 'keyDown' : 'rawKeyDown', ...o, ...(key.length === 1 && !mod ? { text: key } : {}) }); await cmd('Input.dispatchKeyEvent', { type: 'keyUp', ...o }); await wait(120) },
    type: async text => cmd('Input.insertText', { text }),
    until: async (code, label = code, t = 15000) => { for (const end = Date.now() + t; Date.now() < end; await wait(150)) { const v = await ev(`return !!(${code})`); if (v) return v } throw new Error('Tempo esgotado: ' + label) },
    close: async () => { const gone = child.exitCode !== null ? true : new Promise(r => child.once('exit', () => r(true))); cmd('Browser.close').catch(() => {}); if (!(await Promise.race([gone, wait(4000)]))) child.kill(); ws.close() },
  }
  await app.until(`!!document.querySelector('#root')?.firstElementChild`, 'interface montada')
  if (semConta) { await app.until(`document.querySelector('.first,.welcome,.stage,.onboard')`, 'primeira tela'); for (let i = 0; i < 4 && (await app.ev(`return !!document.querySelector('.first')`)); i++) { await app.click('Agora não'); await wait(300) } }
  return app
}
export { existsSync, join, wait }
