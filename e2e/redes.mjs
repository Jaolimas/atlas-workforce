/** Conexões de redes sociais, anúncios e Higgsfield, com a conta e os serviços reais. Não gera, publica nem altera nada e não gasta o plano. Uso: npm run build && node e2e/redes.mjs [pasta para capturas] */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, wait } from './driver.mjs'

const root = mkdtempSync(join(tmpdir(), 'atlas-redes-')), folder = join(root, 'Loja'), shots = process.argv[2]; if (shots) mkdirSync(shots, { recursive: true })
mkdirSync(join(folder, '.claude/agents'), { recursive: true }); writeFileSync(join(folder, '.claude/agents/social.md'), '---\nname: social\ndescription: Cuida das redes.\n---\n\nTexto\n')
async function main(code) {
  const [t] = await (await fetch('http://127.0.0.1:9442/json')).json(), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => (ws.onopen = r))
  const v = await new Promise(res => { ws.onmessage = m => res(JSON.parse(m.data)); ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { awaitPromise: true, returnByValue: true, expression: `(async()=>{const electron=process.getBuiltinModule('module').createRequire(process.execPath)('electron');${code}})()` } })) }); ws.close(); return v.result?.result?.value
}
const app = await launch({ data: join(root, 'dados'), port: 9441, inspect: 9442, ...(process.env.ATLAS_EXE ? { exe: process.env.ATLAS_EXE } : {}) }), shot = async n => { await wait(300); if (shots) await app.shot(join(shots, n + '.jpg')) }; let code = 0
const card = n => `[...document.querySelectorAll('.connector')].find(x=>x.querySelector('.connector-head b')?.innerText.startsWith(${JSON.stringify(n)}))`
const open = async n => { await app.ev(`const c=${card(n)};c.scrollIntoView({block:'start'});if(!c.querySelector('.connector-body'))c.querySelector('.connector-head').click()`); await app.until(`${card(n)}.querySelector('.connector-body')`) }
const go = async n => { await open(n); await app.ev(`${card(n)}.querySelector('.connector-body button.btn.primary').click()`) }
try {
  await main(`electron.dialog.showOpenDialog=async()=>({canceled:false,filePaths:[${JSON.stringify(folder)}]});globalThis.abertos=[];electron.shell.openExternal=async u=>{globalThis.abertos.push(u)}`)
  await app.click('Usar minha conta', 15000); await app.until(`document.querySelector('.welcome')`)
  await app.click('Criar empresa'); await app.click('Escolher pasta'); await app.until(`document.querySelector('.big')`); await app.click('Continuar'); await app.click('Continuar'); await app.click('Continuar'); await app.click('css=.style [role=radio]'); await app.click('Criar empresa'); await app.until(`window.atlasEngine?.debug().actors.length>1`, 'prédio', 30000)
  await app.click('Conexões'); await app.until(`document.querySelectorAll('.connector').length===25`)
  await open('Open Higgsfield'); await shot('80-passo-a-passo'); await app.ev(`${card('Open Higgsfield')}.querySelector('input').focus()`); await app.type('id-de-teste:chave-invalida-de-teste'); await go('Open Higgsfield')
  await app.until(`${card('Open Higgsfield')}.innerText.includes('não aceitou esta chave')`, 'a API real recusa a chave inventada', 30000); await shot('81-chave-recusada'); assert.ok(!app.log().includes('chave-invalida')); console.log('  chave inválida recusada pela API real')
  await open('GitHub'); await shot('84-github'); await main('globalThis.abertos.length=0'); await app.ev(`${card('GitHub')}.querySelector('a.btn').click()`); let gh; for (let i = 0; i < 50 && !(gh = (await main('return globalThis.abertos'))?.[0]); i++) await wait(100)
  assert.ok(gh?.startsWith('https://github.com/settings/personal-access-tokens/new?name=ATLAS'), 'página do token')
  await app.ev(`${card('GitHub')}.querySelector('input').focus()`); await app.type('github_pat_' + 'A'.repeat(22) + '_' + 'B'.repeat(59)); await go('GitHub')
  await app.until(`${card('GitHub')}.innerText.includes('recusou o acesso')`, 'o GitHub real recusa o token inventado', 30000); await shot('85-github-recusado'); assert.ok(!app.log().includes('BBBBBBBB')); console.log('  GitHub: página do token preenchida e token inválido recusado pelo servidor real')
  for (const [n, host] of [['Higgsfield', 'higgsfield.ai'], ['TikTok Ads', 'business-api.tiktok.com']]) {
    await main('globalThis.abertos.length=0'); await go(n); let u; for (let i = 0; i < 100 && !(u = (await main('return globalThis.abertos'))?.[0]); i++) await wait(200)
    assert.ok(u, n + ' não abriu o login'); const x = new URL(u), r = await fetch(u, { redirect: 'manual' }); assert.equal(x.hostname, host); assert.equal(x.searchParams.get('code_challenge_method'), 'S256'); assert.ok(r.status < 400, `${n}: ${r.status}`)
    console.log(`  ${n}: login oficial em ${x.hostname}${x.pathname}, resposta ${r.status}`); await app.ev(`[...${card(n)}.querySelectorAll('button')].find(b=>b.innerText==='Cancelar').click()`); await wait(300)
  }
  await go('Meta Ads'); await app.until(`${card('Meta Ads')}.matches('.ready')`, 'Meta Ads pela conta do Claude', 45000); await open('Meta Ads'); assert.ok(await app.ev(`return ${card('Meta Ads')}.innerText.includes('Como usar')`)); await shot('82-meta-ads'); console.log('  Meta Ads pronto pelo conector oficial da conta')
  await open('Instagram'); await shot('83-redes'); assert.deepEqual(app.errors, [])
} catch (e) { code = 1; console.log('FALHA', e.message, app.errors, app.log().slice(-600)); await shot('falha-redes') } finally { await app.close(); try { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) } catch {} }
console.log(code ? 'com falha' : 'tudo certo'); process.exit(code)
