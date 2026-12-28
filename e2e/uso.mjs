/** Limites do plano acima dos modos de visualização, com a conta real. Não envia nada ao modelo, então não gasta o plano. Uso: npm run build && node e2e/uso.mjs [pasta para capturas] */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, wait } from './driver.mjs'

const root = mkdtempSync(join(tmpdir(), 'atlas-uso-')), shots = process.argv[2]; if (shots) mkdirSync(shots, { recursive: true })
const exe = process.env.ATLAS_EXE, app = await launch({ data: join(root, 'dados'), port: 9421, ...(exe ? { exe } : {}) }), shot = async n => { await wait(500); if (shots) await app.shot(join(shots, n + '.jpg')) }; let code = 0
/** Nada cortado, nada fora da área livre e nada por cima dos botões. */
const fits = async name => {
  const r = await app.ev(`const b=s=>document.querySelector(s)?.getBoundingClientRect(),u=b('.usage'),m=b('.seg-bar'),p=b('.panel'),d=b('.drawer'),cut=[...document.querySelectorAll('.limit>span,.limit>small,.limit b')].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.innerText);return{cut,above:u.bottom<=m.top,left:u.left>=Math.max(220,p?.width?p.right:0),right:u.right<=(d?.width?d.left:innerWidth),size:[Math.round(u.width),Math.round(u.height)]}`)
  assert.deepEqual([r.cut, r.above, r.left, r.right], [[], true, true, true], `${name}: ${JSON.stringify(r)}`); assert.ok(r.size[1] < 72, 'uma linha só: ' + r.size); console.log(`  ${name}: ${r.size.join(' x ')}`)
}
try {
  await app.click('Usar minha conta', 15000); await app.until(`document.querySelector('.welcome')`)
  await app.click('Criar empresa'); await app.click('Abrir demonstração'); await app.until(`document.querySelector('.big')`); await app.click('Continuar'); await app.click('Continuar'); await app.click('Continuar'); await app.click('css=.style [role=radio]'); await app.click('Criar empresa')
  await app.until(`document.querySelectorAll('.usage .limit').length>=2`, 'limites na tela', 30000)
  const [raw, text] = await app.ev(`return [await atlas.claudeUsage(false),[...document.querySelectorAll('.limit')].map(x=>x.innerText.replace(/\\s+/g,' '))]`); console.log('  ' + text.join(' | '))
  raw.limits.forEach((l, i) => { assert.ok(text[i].includes(`${l.used}% usado`) && text[i].includes(l.used >= 100 ? 'Esgotado' : `Restam ${100 - l.used}%`)); if (l.resetsAt) assert.match(text[i], /Renova /) })
  await wait(2500); await fits('normal'); await shot('70-normal')
  await app.click('Visão global'); await fits('global'); await shot('71-global'); await app.click('Prédio completo')
  await app.click('Chat Claude'); await app.until(`document.querySelector('.drawer')&&document.querySelector('.panel')`); await wait(600); await fits('painel e chat'); await shot('72-painel-e-chat')
  await app.cmd('Emulation.setDeviceMetricsOverride', { width: 1024, height: 640, deviceScaleFactor: 1, mobile: false }); await wait(600); await fits('janela mínima'); await shot('73-minima')
  await wait(5000); await app.click('css=.usage'); await wait(3000); assert.ok((await app.ev(`return (await atlas.claudeUsage(false)).at`)) > raw.at, 'o clique atualiza')
  assert.deepEqual(app.errors, [])
} catch (e) { code = 1; console.log('FALHA', e.message, app.errors, app.log().slice(-600)); await shot('falha-uso') } finally { await app.close(); try { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) } catch {} }
console.log(code ? 'com falha' : 'tudo certo'); process.exit(code)
