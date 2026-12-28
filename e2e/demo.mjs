/** Grava a demonstração (vídeo e capturas) no aplicativo real. Uso: node e2e/demo.mjs. Saída em docs/imagens. */
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { launch, wait } from './driver.mjs'
const root = mkdtempSync(join(tmpdir(), 'atlas-demo-')), out = resolve(import.meta.dirname, '../docs/imagens'), frames = []; mkdirSync(out, { recursive: true }); mkdirSync(join(root, 'q'))
const app = await launch({ semConta: true, data: join(root, 'dados'), port: 9361, width: 1440, height: 900 }), shot = n => app.shot(join(out, n + '.jpg'))
try {
  await app.click('Criar empresa'); await app.click('Abrir demonstração'); await app.until(`document.querySelector('.big')`); await wait(500)
  await app.click('Continuar'); await app.click('Continuar'); await app.click('Continuar'); await wait(900); await shot('estilos')
  await app.click('css=.style:nth-child(4) [role=radio]'); await app.click('Criar empresa'); await app.until(`window.atlasEngine?.debug().actors.length===110`); await wait(7000)
  await app.ev(`const c=document.createElement('div');Object.assign(c.style,{position:'fixed',zIndex:99,width:'18px',height:'18px',margin:'-9px',borderRadius:'50%',background:'rgba(255,255,255,.55)',border:'2px solid #fff',pointerEvents:'none',left:'720px',top:'450px',transition:'left .35s,top .35s'});c.id='demo-cursor';document.body.append(c);addEventListener('mousemove',e=>{c.style.left=e.clientX+'px';c.style.top=e.clientY+'px'},true)`)
  let on = true, t0 = Date.now(); const rec = (async () => { while (on) { const t = Date.now() - t0, r = await app.cmd('Page.captureScreenshot', { format: 'jpeg', quality: 82, optimizeForSpeed: true }); const f = `${String(frames.length).padStart(4, '0')}.jpg`; writeFileSync(join(root, 'q', f), Buffer.from(r.data, 'base64')); frames.push({ f, t }); await wait(Math.max(0, 50 - (Date.now() - t0 - t))) } })()
  await shot('predio'); await wait(2500); await app.click('Andar selecionado'); await wait(3500); await shot('andar')
  const who = await app.ev(`return atlasEngine.debug().actors.find(a=>a.floor===atlasEngine.debug().actors.length*0+0&&a.visual==='WORKING')?.id??null`)
  const seat = who && (await app.ev(`return atlasEngine.screenOf('${who}')`)); if (seat) { await app.mouse('mouseMoved', seat.x, seat.y + 30); await wait(1600); await app.clickAt(seat.x, seat.y + 30); await wait(1800); await shot('agente'); await app.click('Seguir').catch(() => {}); await wait(2500); await app.key('Escape'); await app.key('Escape') }
  await app.key('r', 'KeyR'); await app.click('Visão global'); await wait(3000); await shot('global'); await app.click('Atividades'); await wait(2500); await app.click('Aprovações'); await wait(1800); await shot('aprovacoes'); await app.click('Aprovações'); await app.click('Prédio completo'); await wait(2500)
  on = false; await rec
  // A tela de boas-vindas usa um retrato real do prédio.
  const box = await app.ev(`document.querySelector('#demo-cursor').remove();const e=atlasEngine,h=[...document.querySelectorAll('body *')].filter(x=>getComputedStyle(x).position!=='static'&&!x.querySelector('canvas')&&x.tagName!=='CANVAS');h.forEach(x=>x.style.visibility='hidden');return 1`)
  await wait(400); await app.shot(join(root, 'predio.png'))
} finally { await app.close() }
writeFileSync(join(root, 'q', 'lista.json'), JSON.stringify(frames))
const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE
const r = spawnSync(createRequire(import.meta.url)('electron'), [resolve(import.meta.dirname, 'encode.cjs'), join(root, 'q'), join(out, 'demonstracao')], { env, encoding: 'utf8', timeout: 80000 }); console.log(r.stdout, r.stderr.slice(-600))
copyFileSync(join(root, 'predio.png'), join(process.argv[2] ?? out, 'boas-vindas.png')); console.log(frames.length, 'quadros'); rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
