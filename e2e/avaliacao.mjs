/** Uma empresa que produz roteiro, áudio e vídeo sozinha e para só nas avaliações. Usa a conta real. Uso: npm run build && node e2e/avaliacao.mjs [pasta para capturas] */
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, wait } from './driver.mjs'
import { mp3, mp4, plays } from './midia.mjs'

const root = mkdtempSync(join(tmpdir(), 'atlas-avaliacao-')), folder = join(root, 'Estudio'), shots = process.argv[2], t0 = Date.now(), put = (p, t) => { mkdirSync(join(folder, p, '..'), { recursive: true }); writeFileSync(join(folder, p), t) }
if (shots) mkdirSync(shots, { recursive: true })
const say = m => console.log(`  ${((Date.now() - t0) / 1000).toFixed(0).padStart(3)}s  ${m}`), shot = async n => { if (shots) await app.shot(join(shots, n + '.jpg')) }
put('.claude/agents/estudio.md', '---\nname: estudio\ndescription: Escreve roteiros e gera áudios e vídeos com os scripts da pasta scripts.\ntools: Read, Write, Bash\nmodel: sonnet\n---\n\nVocê produz vídeos curtos. Áudio: `node scripts/voz.mjs <roteiro> <saida.mp3>`. Vídeo: `node scripts/montar.mjs <audio> <saida.mp4>`.\n')
const script = src => `import{copyFileSync,mkdirSync,existsSync}from'node:fs';import{dirname}from'node:path';const[,,a,b]=process.argv;if(!existsSync(a))throw Error('falta '+a);mkdirSync(dirname(b),{recursive:true});copyFileSync(new URL('${src}',import.meta.url),b);console.log('pronto: '+b)\n`
put('scripts/voz.mjs', script('voz.bin')); put('scripts/montar.mjs', script('video.bin')); put('scripts/voz.bin', mp3())
const app = await launch({ data: join(root, 'dados'), port: 9401, inspect: 9402 }), reviews = []; let code = 0
try {
  await app.click('Usar minha conta', 15000); await app.until(`document.querySelector('.welcome')`); put('scripts/video.bin', await mp4(app))
  const t = (await (await fetch('http://127.0.0.1:9402/json')).json())[0], ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => (ws.onopen = r)); await new Promise(r => { ws.onmessage = r; ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: `process.getBuiltinModule('module').createRequire(process.execPath)('electron').dialog.showOpenDialog=async()=>({canceled:false,filePaths:[${JSON.stringify(folder)}]})` } })) }); ws.close()
  await app.click('Criar empresa'); await app.click('Escolher pasta'); await app.until(`document.querySelector('.big')`); await app.click('Continuar'); await app.click('Continuar'); await app.click('Continuar'); await app.click('css=.style [role=radio]'); await app.click('Criar empresa'); await app.until(`window.atlasEngine?.debug().actors.length>1`, 'prédio', 30000)
  await app.click('Chat Claude'); await app.until(`document.querySelector('.autonomy select')?.value==='auto'`, 'autônomo por padrão'); await app.ev(`const s=document.querySelector('.autonomy select');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,'full');s.dispatchEvent(new Event('change',{bubbles:true}))`); await app.until(`document.querySelector('.autonomy p')?.innerText.startsWith('Faz tudo')`)
  await app.ev(`document.querySelector('.composer textarea').focus()`); await app.type('Peça ao estudio um vídeo curto sobre uma caneca de cerâmica: roteiro em roteiros/caneca.md com no máximo 60 palavras, narração em audios/caneca.mp3 e vídeo final em videos/caneca.mp4. É um ensaio do processo: os scripts entregam áudio e vídeo provisórios, sem narração, e isso está certo. Siga até o vídeo.'); await app.click('Enviar'); await app.until(`document.querySelector('[aria-label=Parar]')`, 'começar', 10000)
  let freed = false
  for (const end = Date.now() + 280000; ; await wait(400)) {
    if (Date.now() > end) throw new Error('Tempo esgotado: ' + JSON.stringify(reviews))
    const s = await app.ev(`return{busy:!!document.querySelector('[aria-label=Parar]'),ask:document.querySelector('.talk>.approval.pending')?.innerText.slice(0,300)??null,stage:document.querySelector('.card .review-stage')?.innerText??null,files:[...document.querySelectorAll('.card .viewer header b')].map(x=>x.innerText)}`)
    if (s.ask && !freed && (await app.ev(`return [...document.querySelectorAll('.talk>.approval.pending button')].some(b=>b.innerText.includes('executar programas e scripts'))`))) { freed = true; await wait(700); await shot('6p-programas'); await app.click('Aprovar e sempre permitir: executar programas e scripts nesta empresa'); say('programas liberados uma vez'); await wait(500); continue }
    assert.equal(s.ask, null, 'depois de liberar programas, nada mais pede autorização: ' + s.ask); if (!s.busy) break
    if (!s.stage) continue
    const media = await app.ev(`return document.querySelector('.card video')?'video':document.querySelector('.card audio')?'audio':'texto'`), n = reviews.length; await wait(700); await shot(`6${n}-avaliacao`)
    if (media !== 'texto') { const p = await plays(app, `.card ${media}`); assert.ok(p.duration > 1 && p.played > 0, JSON.stringify(p)) }
    const has = f => existsSync(join(folder, f)); say(`${s.stage}: ${s.files.join(', ')} (${media})`)
    if (!n) { assert.match(s.stage, /roteiro/i); assert.ok(!has('audios/caneca.mp3'), 'o áudio espera o roteiro'); await app.click('Pedir ajustes'); await app.type('Inclua a frase: feito à mão em Olinda.'); await wait(200); await shot('6x-ajustes'); await app.click('Enviar ajustes') }
    else { if (media === 'audio') assert.ok(!has('videos/caneca.mp4'), 'o vídeo espera o áudio'); await app.click('css=.card .btn.primary') }
    reviews.push([s.stage, media, ...s.files]); await wait(900)
  }
  say('fim: ' + (await app.ev(`return [...document.querySelectorAll('.msg.assistant')].at(-1)?.innerText??''`)).slice(0, 220).replace(/\s+/g, ' ')); assert.match(readFileSync(join(folder, 'roteiros/caneca.md'), 'utf8'), /feito à mão em olinda/i)
  assert.ok(reviews.filter(r => /roteiro/i.test(r[0])).length >= 2, 'o roteiro voltou depois do ajuste'); for (const m of ['audio', 'video']) assert.ok(reviews.some(r => r[1] === m), `${m} avaliado`)
  await app.click('Arquivos'); await app.until(`document.querySelectorAll('.doclist .row').length>=3`); const rows = await app.ev(`return [...document.querySelectorAll('.doclist .row')].map(x=>x.innerText.replace(/\\s+/g,' '))`); say(rows.join(' | ')); for (const f of ['caneca.md', 'caneca.mp3', 'caneca.mp4']) assert.ok(rows.some(r => r.includes(f)), f); assert.ok(!rows.some(r => /voz\.bin/.test(r)), 'só o que foi gerado')
  await app.click('caneca.mp4'); await app.until(`document.querySelector('.viewer video')`); await wait(500); await shot('69-arquivos'); assert.deepEqual(app.errors, [])
} catch (e) { code = 1; console.log('FALHA', e.message, app.errors); await shot('falha-avaliacao') } finally { await app.close(); try { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) } catch {} }
console.log(code ? 'com falha' : 'tudo certo'); process.exit(code)
