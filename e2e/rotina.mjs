/** Uma rotina dispara sozinha, no horário, com a conta real (até 2 min). Uso: npm run build && node e2e/rotina.mjs [pasta para capturas] */
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, wait } from './driver.mjs'
const root = mkdtempSync(join(tmpdir(), 'atlas-rotina-')), folder = join(root, 'Equipe'), shots = process.argv[2]; mkdirSync(join(folder, '.claude/agents'), { recursive: true }); if (shots) mkdirSync(shots, { recursive: true })
writeFileSync(join(folder, '.claude/agents/redator.md'), '---\nname: redator\ndescription: Escreve documentos curtos.\nmodel: haiku\n---\n\nEscreva curto.\n')
const app = await launch({ data: join(root, 'dados'), port: 9381, inspect: 9382, width: 1024, height: 640 }), shot = n => shots && app.shot(join(shots, n + '.jpg'))
let code = 0
try {
  await app.click('Usar minha conta', 15000); await app.until(`document.querySelector('.welcome')`)
  const [t] = await (await fetch('http://127.0.0.1:9382/json')).json(), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => (ws.onopen = r)); await new Promise(r => { ws.onmessage = r; ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: `process.getBuiltinModule('module').createRequire(process.execPath)('electron').dialog.showOpenDialog=async()=>({canceled:false,filePaths:[${JSON.stringify(folder)}]});0` } })) }); ws.close()
  await app.click('Criar empresa'); await app.click('Escolher pasta'); await app.until(`document.querySelector('.big')`); for (let i = 0; i < 3; i++) await app.click('Continuar'); await app.click('css=.style [role=radio]'); await app.click('Criar empresa'); await app.until(`window.atlasEngine?.debug().actors.length>1`, 'prédio', 30000)
  await app.click('Chat Claude'); await app.until(`document.querySelector('.autonomy select')`); await app.ev(`const s=document.querySelector('.autonomy select');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,'auto');s.dispatchEvent(new Event('change',{bubbles:true}))`); await wait(400); await app.click('Trabalho'); await wait(400); await shot('50-minimo-trabalho'); await app.click('css=.drawer header button:last-child, .chat header button:last-child').catch(() => {})
  await app.click('Rotinas'); await app.click('Nova rotina'); await app.type('Teste'); await app.ev(`document.querySelector('.form textarea').focus()`); await app.type('Grave o arquivo rotina.md na pasta da empresa com a palavra FUNCIONOU. Nada mais.')
  const d = new Date(Date.now() + 65000), at = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  await app.ev(`const s=document.querySelector('.form input[type=time]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(s,'${at}');s.dispatchEvent(new Event('input',{bubbles:true}))`); await app.click('Salvar rotina'); await app.until(`document.querySelector('.routine time')?.innerText==='${at}'`); await shot('51-minimo-rotina'); console.log('  marcada para', at)
  const file = join(folder, 'rotina.md'); for (const end = Date.now() + 130000; !existsSync(file); await wait(500)) if (Date.now() > end) throw new Error('A rotina não rodou')
  assert.match(readFileSync(file, 'utf8'), /FUNCIONOU/); console.log('  rodou sozinha às', new Date().toTimeString().slice(0, 8)); await app.click('Chat Claude'); await wait(1500); await shot('52-minimo-chat'); assert.deepEqual(app.errors, [])
} catch (e) { code = 1; console.log('FALHA', e.message, app.errors); await shot('falha-rotina') } finally { await app.close(); try { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) } catch {} }
console.log(code ? 'com falha' : 'tudo certo'); process.exit(code)
