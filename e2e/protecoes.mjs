/** Modo padrão, limite de gasto e rede local, no aplicativo real, sem conta e sem gastar nada. A API do Higgsfield é simulada só para aceitar a chave falsa. Uso: npm run build && node e2e/protecoes.mjs [pasta para capturas] */
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, wait } from './driver.mjs'

const root = mkdtempSync(join(tmpdir(), 'atlas-protecoes-')), folder = join(root, 'Loja'), shots = process.argv[2]; if (shots) mkdirSync(shots, { recursive: true })
mkdirSync(join(folder, '.claude/agents'), { recursive: true }); writeFileSync(join(folder, '.claude/agents/social.md'), '---\nname: social\ndescription: Cuida das redes.\n---\n\nTexto\n')
let hits = 0; const inside = createServer((_q, r) => { hits++; r.setHeader('access-control-allow-origin', '*'); r.end('dentro da rede') }); await new Promise(r => inside.listen(0, () => r())); const port = inside.address().port
async function main(code) {
  const [t] = await (await fetch('http://127.0.0.1:9462/json')).json(), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => (ws.onopen = r))
  const v = await new Promise(res => { ws.onmessage = m => res(JSON.parse(m.data)); ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { awaitPromise: true, returnByValue: true, expression: `(async()=>{const electron=process.getBuiltinModule('module').createRequire(process.execPath)('electron'),tab=electron.webContents.getAllWebContents().find(c=>/^https?:/.test(c.getURL()));${code}})()` } })) }); ws.close()
  if (v.result?.exceptionDetails) throw new Error(v.result.exceptionDetails.exception?.description); return v.result?.result?.value
}
const app = await launch({ data: join(root, 'dados'), port: 9461, inspect: 9462, semConta: true }), shot = async n => { await wait(300); if (shots) await app.shot(join(shots, n + '.jpg')) }; let code = 0
try {
  await main(`electron.dialog.showOpenDialog=async()=>({canceled:false,filePaths:[${JSON.stringify(folder)}]});const real=globalThis.fetch;globalThis.fetch=async(u,o)=>String(u).startsWith('https://api.higgsfield.ai/')?new Response('{"detail":"Not found"}',{status:404}):real(u,o)`)
  await app.click('Criar empresa'); await app.click('Escolher pasta'); await app.until(`document.querySelector('.big')`); await app.click('Continuar'); await app.click('Continuar'); await app.click('Continuar'); await app.click('css=.style [role=radio]'); await app.click('Criar empresa'); await app.until(`window.atlasEngine?.debug().actors.length>1`, 'prédio', 30000)
  const call = (name, ...a) => app.ev(`const id=(await atlas.sessions())[0].id;try{const r=await atlas[${JSON.stringify(name)}](id,...${JSON.stringify(a)});return{r:r?.ok===false?null:r?.value??r,e:r?.ok===false?JSON.stringify(r):null}}catch(e){return{r:null,e:String(e.message)}}`)
  assert.equal((await call('company')).r.autonomy, 'auto'); console.log('  empresa nova no Autônomo')
  for (const u of [`http://127.0.0.1:${port}/`, `http://localtest.me:${port}/`, `http://[::1]:${port}/`]) { await call('browserGo', u); let x; for (let i = 0; i < 40 && !(x = (await call('browser')).r)?.error; i++) await wait(100); assert.match(String(x?.error), /rede local/, u); assert.equal(x.url, '') }
  await call('browserGo', 'https://example.com/'); let url; for (let i = 0; i < 60 && !/example/.test(url = await main('return tab?.getURL()') ?? ''); i++) await wait(250); assert.match(url, /example\.com/)
  // Uma página já aberta também não alcança a rede, nem por um nome público.
  assert.equal(await main(`return tab.executeJavaScript("fetch('http://localtest.me:${port}/',{mode:'no-cors'}).then(()=>'abriu',()=>'barrado')")`), 'barrado'); assert.equal(hits, 0); console.log('  site público abre; rede local barrada, também por nome público')
  await app.click('Conexões'); await app.until(`document.querySelectorAll('.connector').length===25`)
  const card = `[...document.querySelectorAll('.connector')].find(x=>x.querySelector('.connector-head b')?.innerText.startsWith('Open Higgsfield'))`
  await app.ev(`const c=${card};c.scrollIntoView();if(!c.querySelector('.connector-body'))c.querySelector('.connector-head').click()`); await app.until(`${card}.querySelector('input')`); await app.ev(`${card}.querySelector('input').focus()`); await app.type('id-de-teste:chave-falsa-de-teste'); await app.ev(`${card}.querySelector('.btn.primary').click()`)
  await app.until(`${card}.querySelector('.spend')`, 'limite de gasto', 20000); await app.ev(`${card}.querySelector('.spend').scrollIntoView({block:'center'})`); await shot('90-limite')
  const set = async (n, v) => app.ev(`const i=${card}.querySelectorAll('.spend input')[${n}];Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,${JSON.stringify(v)});i.dispatchEvent(new Event('input',{bubbles:true}))`), save = `${card}.querySelector('.spend button')`
  await set(0, '20'); assert.equal(await app.ev(`return ${save}.disabled`), true, 'geração acima do dia'); await set(0, '0,5'); await set(1, '3'); await app.until(`!${save}.disabled`); await app.ev(`${save}.click()`); await app.until(`${save}.disabled`); assert.deepEqual((await call('spending', null)).r, { each: 0.5, day: 3, today: 0 })
  for (const bad of [{ each: 9, day: 1 }, { each: -1, day: 1 }, { each: 1, day: 1e9 }, { each: 1 }, { each: 1, day: 2, today: -50 }]) assert.ok((await call('spending', bad)).e, JSON.stringify(bad)); assert.equal((await call('spending', null)).r.day, 3); console.log('  limite salvo; valores inválidos recusados pelo processo principal')
  assert.ok(!app.log().includes('chave-falsa')); assert.deepEqual(app.errors.filter(e => !/localtest|ERR_/.test(e)), [])
} catch (e) { code = 1; console.log('FALHA', e.message, app.errors, app.log().slice(-600)); await shot('falha-protecoes') } finally { await app.close(); inside.close(); inside.closeAllConnections(); try { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) } catch {} }
console.log(code ? 'com falha' : 'tudo certo'); process.exit(code)
