/** Painéis de trabalho, sem conta e sem gastar o plano. Uso: npm run build && node e2e/trabalho.mjs [pasta para capturas] */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, wait } from './driver.mjs'
import { mp3, mp4, pdf, plays } from './midia.mjs'

const root = mkdtempSync(join(tmpdir(), 'atlas-trabalho-')), folder = join(root, 'Vagas'), shots = process.argv[2], put = (p, t) => { mkdirSync(join(folder, p, '..'), { recursive: true }); writeFileSync(join(folder, p), t) }
if (shots) mkdirSync(shots, { recursive: true })
put('.claude/agents/buscador.md', '---\nname: buscador\ndescription: Procura vagas.\n---\n\nTexto\n'); put('vagas/lista.md', '# Vagas de hoje\n\n- **Analista** na Empresa Azul\n- Designer\n'); put('site/pagina.html', '<h1 style="color:green">Olá</h1><script>document.body.innerHTML="SCRIPT RODOU"</script>')
const site = createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); if (q.url === '/baixar') r.setHeader('content-disposition', 'attachment; filename=x.exe'); r.end(`<!doctype html><title>Vagas ${q.url}</title><body style="font:18px system-ui;padding:30px;background:#eaf3ff"><h1>Página ${q.url}</h1><a href="/outra">Outra</a>`) })
await new Promise(r => site.listen(0, '127.0.0.1', r)); const url = `http://127.0.0.1:${site.address().port}`
async function main(code) {
  const [t] = await (await fetch('http://127.0.0.1:9372/json')).json(), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => (ws.onopen = r))
  const v = await new Promise(res => { ws.onmessage = m => res(JSON.parse(m.data)); ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { awaitPromise: true, returnByValue: true, expression: `(async()=>{const electron=process.getBuiltinModule('module').createRequire(process.execPath)('electron'),w=electron.BrowserWindow.getAllWindows()[0],tab=electron.webContents.getAllWebContents().find(c=>/^http/.test(c.getURL())),view=w.contentView.children.find(c=>c.webContents&&c.webContents===tab);${code}})()` } })) }); ws.close(); if (v.result?.exceptionDetails) throw new Error(JSON.stringify(v.result.exceptionDetails)); return v.result?.result?.value
}
const app = await launch({ data: join(root, 'dados'), port: 9371, inspect: 9372, semConta: true, env: { ATLAS_BROWSER_LOCAL: '1' } }), shot = async n => { if (shots) await app.shot(join(shots, n + '.jpg')) }
let code = 0
try {
  await main(`electron.dialog.showOpenDialog=async()=>({canceled:false,filePaths:[${JSON.stringify(folder)}]})`)
  await app.click('Criar empresa'); await app.click('Escolher pasta'); await app.until(`document.querySelector('.big')`); await app.click('Continuar'); await app.click('Continuar'); await app.click('Continuar'); await app.click('css=.style [role=radio]'); await app.click('Criar empresa'); await app.until(`window.atlasEngine?.debug().actors.length>1`, 'prédio', 30000)
  await app.click('Trabalho'); await app.until(`document.querySelector('.panel.wide')`); await shot('40-vazio')
  await app.click('Navegador'); await app.ev(`document.querySelector('.webbar input').focus()`); await app.type(url + '/inicio'); await app.ev(`document.querySelector('.webbar').requestSubmit()`)
  for (let i = 0; i < 40 && !(await main('return !!view')); i++) await wait(150)
  await wait(700); const b = JSON.parse(await main('return JSON.stringify(view.getBounds())')), h = await app.ev(`const r=document.querySelector('.hole').getBoundingClientRect();return{x:Math.round(r.x),y:Math.round(r.y),width:Math.round(r.width),height:Math.round(r.height)}`)
  for (const k of ['x', 'y', 'width', 'height']) assert.ok(Math.abs(b[k] - h[k]) <= 2, `posição ${k}: ${b[k]} e ${h[k]}`); assert.ok(b.width > 400); console.log('  navegador no lugar', JSON.stringify(b))
  if (shots) writeFileSync(join(shots, '41-janela.png'), Buffer.from(await main(`return (await tab.capturePage()).toPNG().toString('base64')`), 'base64')); await shot('41-navegador')
  assert.equal(await main(`return tab.executeJavaScript('typeof require+typeof process+typeof atlas')`), 'undefinedundefinedundefined'); await main(`tab.loadURL(${JSON.stringify(url)}+'/baixar').catch(()=>{});tab.executeJavaScript('window.open("file:///c:/windows")').catch(()=>{})`); await wait(600); assert.match(await main('return tab.getURL()'), /inicio|baixar/); console.log('  sem Node, sem download, sem arquivos locais')
  await app.click('Configurações'); for (let i = 0; i < 20 && (await main('return !!view')); i++) await wait(100); assert.equal(await main('return !!view'), false, 'a página não cobre as janelas do ATLAS'); await app.key('Escape')
  put('audios/voz.mp3', mp3()); put('proposta.pdf', pdf()); put('videos/caneca.mp4', await mp4(app))
  await app.click('Arquivos'); await app.until(`document.querySelector('.panel .empty')?.innerText.includes('Nenhum arquivo gerado')`, 'nada é atribuído a um agente sem prova'); await app.click('css=.panel .empty .btn'); await app.click('lista.md'); await app.until(`document.querySelector('.viewer .prose strong')`); await shot('42-documento'); await app.click('pagina.html'); await app.until(`document.querySelector('.viewer iframe')`); await wait(300); await shot('43-html'); assert.equal(await app.ev(`return document.querySelectorAll('.doclist .row').length`), 5); console.log('  documentos')
  await app.click('voz.mp3'); await app.until(`document.querySelector('.viewer audio')`); const a = await plays(app, '.viewer audio'); assert.ok(a.duration > 2.5 && a.played > 0 && a.seek >= 1, JSON.stringify(a)); await shot('43-audio')
  await app.click('caneca.mp4'); await app.until(`document.querySelector('.viewer video')`); const v = await plays(app, '.viewer video'); assert.ok(v.width === 640 && v.played > 0 && v.seek >= 1, JSON.stringify(v)); await shot('43-video')
  await app.click('proposta.pdf'); await app.until(`document.querySelector('.viewer iframe')`); await wait(1500); await shot('43-pdf'); await app.click('Vídeos 1'); assert.equal(await app.ev(`return document.querySelectorAll('.doclist .row').length`), 1); console.log('  áudio, vídeo e PDF', JSON.stringify([a, v]))
  assert.equal(await app.ev(`const id=(await atlas.sessions())[0].id;return new Promise(k=>{const i=new Image();i.onload=()=>k('abriu');i.onerror=()=>k('recusado');i.src='atlas://arquivo/'+id+'/'+encodeURIComponent('../fora.png')})`), 'recusado')
  await app.click('Conexões'); await app.until(`document.querySelectorAll('.connector').length===19`); await app.click('Notion'); await shot('44-conexoes'); await app.click('PostgreSQL'); await app.ev(`document.querySelector('.connector input').focus()`); await app.type('mysql://nao-serve'); await app.click('css=.connector:has(input) .btn.primary'); await app.until(`document.querySelector('.connector.error')`); await wait(200); await shot('45-erro')
  await app.click('Rotinas'); await app.click('Nova rotina'); await app.type('Buscar vagas'); await app.ev(`document.querySelector('.form textarea').focus()`); await app.type('Encontre 10 vagas'); await app.click('Salvar rotina'); await app.until(`document.querySelector('.routine')`); await shot('46-rotinas')
  await app.cmd('Emulation.setDeviceMetricsOverride', { width: 1024, height: 640, deviceScaleFactor: 1, mobile: false }); await app.click('Chat Claude'); await app.until(`document.querySelector('.drawer')`); await app.click('Rotinas'); await app.until(`document.querySelector('.panel')?.getClientRects().length&&!document.querySelector('.drawer')`, 'seção visível na janela mínima'); console.log('  janela mínima')
  const bad = app.errors.filter(e => !/Blocked script execution|status of 404/.test(e)); assert.deepEqual(bad, [])
} catch (e) { code = 1; console.log('FALHA', e.message, app.errors); await shot('falha-trabalho') } finally { await app.close(); site.close(); try { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) } catch {} }
console.log(code ? 'com falha' : 'tudo certo'); process.exit(code)
