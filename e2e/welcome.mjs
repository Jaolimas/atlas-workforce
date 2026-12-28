/** Fotografa um prédio real de três andares para a tela inicial. Uso: node e2e/welcome.mjs. Saída: public/welcome.jpg */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { launch, wait } from './driver.mjs'
const root = mkdtempSync(join(tmpdir(), 'atlas-foto-')), project = join(root, 'Estudio'), names = []
for (const d of ['criacao', 'produto', 'operacao']) for (let i = 1; i <= 9; i++) { const n = `${d}-${i}`, f = join(project, '.claude/agents', d, n + '.md'); names.push(n); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, `---\nname: ${n}\ndescription: Agente ${n}\n---\n`) }
const app = await launch({ semConta: true, data: join(root, 'dados'), port: 9371, inspect: 9372, width: 1960, height: 1400 })
try {
  const [t] = await (await fetch('http://127.0.0.1:9372/json')).json(), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => (ws.onopen = r))
  await new Promise(r => { ws.onmessage = r; ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: `process.getBuiltinModule('module').createRequire(process.execPath)('electron').dialog.showOpenDialog=async()=>({canceled:false,filePaths:[${JSON.stringify(project)}]});0` } })) }); ws.close()
  await app.click('Criar empresa'); await app.click('Escolher pasta'); await app.until(`document.querySelector('.big')?.value`)
  for (let i = 0; i < 3; i++) await app.click('Continuar'); await app.click('css=.style:nth-child(1) [role=radio]'); await app.click('Criar empresa'); await app.until(`window.atlasEngine?.debug().actors.length>=27`)
  await app.click('Ligar tempo real'); await app.until(`document.querySelector('.statusbar').innerText.includes('CONECTADO')`)
  const url = JSON.parse(readFileSync(join(project, '.claude/settings.local.json'), 'utf8')).hooks.Stop[0].hooks[0].url
  for (const [i, n] of names.entries()) if (i % 3) await fetch(url, { method: 'POST', body: JSON.stringify({ session_id: 's', prompt_id: 'p', hook_event_name: 'SubagentStart', agent_id: n, agent_type: n }) })
  await app.click('Prédio completo'); await app.click('css=.panel > header button'); await wait(9000)
  await app.ev(`const c=document.querySelector('canvas');[...document.querySelectorAll('body *')].forEach(x=>{if(x!==c&&!x.contains(c))x.style.visibility='hidden'})`); await wait(1500)
  const r = await app.cmd('Page.captureScreenshot', { format: 'jpeg', quality: 90, clip: { x: 0, y: 0, width: 1960, height: 1400, scale: 1 } }); writeFileSync(resolve(import.meta.dirname, '../public/welcome.jpg'), Buffer.from(r.data, 'base64'))
} finally { await app.close(); rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) }
