/** Cada sessão com a sua conversa e o seu memory.md, com a conta real. Gasta pouco do plano. Uso: npm run build && node e2e/memoria.mjs [pasta para capturas] */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, wait } from './driver.mjs'

const root = mkdtempSync(join(tmpdir(), 'atlas-memoria-')), folder = join(root, 'Loja'), data = join(root, 'dados'), shots = process.argv[2]; if (shots) mkdirSync(shots, { recursive: true })
mkdirSync(join(folder, '.claude', 'agents'), { recursive: true }); writeFileSync(join(folder, '.claude', 'agents', 'redator.md'), '---\nname: redator\ndescription: Escreve textos.\n---\n\nTexto\n')
const exe = process.env.ATLAS_EXE, open = () => launch({ data, port: 9431, inspect: exe ? undefined : 9432, ...(exe ? { exe } : {}) })
let app = await open(), code = 0
const shot = async n => { await wait(500); if (shots) await app.shot(join(shots, n + '.jpg')) }
/** Fala direto com o processo principal, que é o mesmo caminho dos botões. */
const ask = (id, text) => app.ev(`await atlas.claudeModel('claude-haiku-5-5');await new Promise((ok,no)=>{const off=atlas.on('chat',d=>{if(d.sessionId===${JSON.stringify(id)}&&(d.kind==='done'||d.kind==='error')){off();d.kind==='done'?ok():no(new Error(d.text))}});atlas.chatSend(${JSON.stringify(id)},'consult',${JSON.stringify(text)},[]).catch(no)});return (await atlas.chatHistory(${JSON.stringify(id)},'consult')).at(-1).text`)
const notes = id => app.ev(`return (await atlas.sessionMemory(${JSON.stringify(id)})).notes`)
try {
  await app.click('Usar minha conta', 15000); await app.until(`document.querySelector('.welcome')`)
  // Duas sessões na mesma pasta: o caso em que a memória do Claude Code se misturava.
  const ids = []
  const { ws, main } = await inspect(); await main(`electron.dialog.showOpenDialog=async()=>({canceled:false,filePaths:[${JSON.stringify(folder)}]})`); ws.close()
  for (const name of ['Azul', 'Verde']) ids.push(await app.ev(`const d=await atlas.createDraft(),p=await atlas.pickProject(d,false);await atlas.commit(d,{name:${JSON.stringify(name)},description:'',style:'startup',departments:p.departments.map(({name,managerKey,agentKeys})=>({name,managerKey,agentKeys}))});return d`))
  const [a, b] = ids
  console.log('  Azul:', (await ask(a, 'Lembre para sempre: o mascote da marca é a capivara Zuleide. Responda só "ok".')).slice(0, 80))
  assert.match(await notes(a), /Zuleide/, 'anotou'); assert.doesNotMatch(await notes(b), /Zuleide/)
  const other = await ask(b, 'Qual é o nome do mascote da marca? Se não souber, responda só "não sei".'); console.log('  Verde:', other.slice(0, 120)); assert.doesNotMatch(other, /Zuleide/i, 'uma sessão não sabe da outra')
  // Sem a conversa, a memória continua.
  await app.ev(`await atlas.chatClear(${JSON.stringify(a)},'consult')`); assert.match(await notes(a), /Zuleide/)
  const file = await app.ev(`return (await atlas.sessionMemory(${JSON.stringify(a)})).path`); assert.doesNotMatch(readFileSync(file, 'utf8'), /Responda só/, 'a conversa limpa sai do arquivo')
  await app.close(); await wait(800); app = await open(); await app.until(`document.querySelector('.titlebar nav button')`)
  const again = await ask(a, 'Qual é o nome do mascote da marca? Responda só o nome.'); console.log('  Azul, depois de limpar e reabrir:', again.slice(0, 80)); assert.match(again, /Zuleide/i)
  assert.match(readFileSync(file, 'utf8'), /Qual é o nome do mascote/, 'a conversa está no arquivo'); assert.equal(await app.ev(`return (await atlas.chatHistory(${JSON.stringify(b)},'consult')).length`), 2)
  await app.ev(`[...document.querySelectorAll('.titlebar nav button')][0].click()`); await wait(1200); await app.click('Sessões'); await app.click('Chat Claude'); await app.until(`document.querySelector('.drawer .msg')`); await shot('80-sessoes-e-chat')
  await app.click('css=.drawer .chat-head button[aria-label^="Memória"]'); await app.until(`document.querySelector('.memory-notes')?.innerText.includes('Zuleide')`, 'memória na tela'); await shot('81-memoria'); await app.key('Escape')
  await app.until(`!document.querySelector('dialog')`, 'fechou'); await app.click('css=.session button[aria-label="Memória de Verde"]'); await app.until(`document.querySelector('.memory-notes')`); assert.doesNotMatch(await app.ev(`return document.querySelector('.memory-notes').innerText`), /Zuleide/); await shot('82-outra-sessao')
  assert.deepEqual(app.errors, [])
} catch (e) { code = 1; console.log('FALHA', e.message, app.errors, app.log().slice(-600)); await shot('falha-memoria').catch(() => {}) } finally { await app.close(); try { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) } catch {} }
console.log(code ? 'com falha' : 'tudo certo'); process.exit(code)

async function inspect() {
  const [t] = await (await fetch('http://127.0.0.1:9432/json')).json(), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => (ws.onopen = r))
  return { ws, main: async js => { const v = await new Promise(res => { ws.onmessage = m => res(JSON.parse(m.data)); ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { awaitPromise: true, returnByValue: true, expression: `(async()=>{const electron=process.getBuiltinModule('module').createRequire(process.execPath)('electron');${js}})()` } })) }); if (v.result?.exceptionDetails) throw new Error(JSON.stringify(v.result.exceptionDetails)) } }
}
