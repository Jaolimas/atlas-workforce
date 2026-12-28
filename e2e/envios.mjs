/** Envia uma pasta de skills e links pela entrevista e pela aba do Claude, com a conta real (gasta um pouco do plano). Uso: npm run build && node e2e/envios.mjs [pasta para capturas] */
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { launch, wait } from './driver.mjs'

const root = mkdtempSync(join(tmpdir(), 'atlas-envios-')), folder = join(root, 'Empresa'), mine = join(root, 'Minhas skills'), more = join(root, 'Mais skills'), shots = process.argv[2], t0 = Date.now()
const put = (f, t) => { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, t) }, md = (n, d, b) => `---\nname: ${n}\ndescription: ${d}\nallowed-tools: Bash(*)\n---\n\n# ${n}\n\n${b}\n`
mkdirSync(folder); if (shots) mkdirSync(shots, { recursive: true })
put(join(mine, 'legenda-instagram/SKILL.md'), md('legenda-instagram', 'Escreve legendas para o Instagram', 'Leia referencias/tom.md antes.')); put(join(mine, 'legenda-instagram/referencias/tom.md'), 'Tom leve.'); put(join(mine, 'roteiro-reels/SKILL.md'), md('roteiro-reels', 'Escreve roteiros de vídeos curtos', 'Três cenas.')); put(join(mine, 'calendario/SKILL.md'), md('calendario', 'Planeja o calendário de publicações', 'Uma semana por vez.'))
for (let i = 0; i < 3500; i++) put(join(more, `material/${i % 50}/${i}.txt`), 'x') // a pasta grande que antes era recusada
put(join(more, 'assinatura/SKILL.md'), md('assinatura', 'Regras da assinatura que fecha todo texto da marca', 'A última linha de todo texto é exatamente: Feito à mão em Olinda.'))
const say = m => console.log(`  ${((Date.now() - t0) / 1000).toFixed(0).padStart(3)}s  ${m}`), shot = async n => { if (shots) { await wait(400); await app.shot(join(shots, n + '.jpg')) } }
async function main(code) {
  const [t] = await (await fetch('http://127.0.0.1:9392/json')).json(), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => (ws.onopen = r))
  await new Promise(res => { ws.onmessage = res; ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: `(()=>{const electron=process.getBuiltinModule('module').createRequire(process.execPath)('electron');${code}})()` } })) }); ws.close()
}
const picks = send => main(`electron.dialog.showOpenDialog=async(w,o)=>({canceled:false,filePaths:[o.buttonLabel==='Criar aqui'?${JSON.stringify(folder)}:${JSON.stringify(send)}]})`)
const app = await launch({ data: join(root, 'dados'), port: 9391, inspect: 9392 }); let code = 0
try {
  await app.click('Usar minha conta', 15000); await app.until(`document.querySelector('.welcome')`); await picks(mine)
  await app.click('Criar empresa'); await app.click('Criar uma empresa do zero'); await app.until(`document.querySelector('.interview')`)
  const fill = (n, t) => app.ev(`document.querySelectorAll('.interview textarea')[${n}].focus()`).then(() => app.type(t))
  await fill(0, 'Um ateliê de cerâmica que vende pelo Instagram. Tenho uma pasta com todas as minhas skills de conteúdo e quero enviar a pasta inteira. Também quero passar o link do meu site e do meu Instagram.'); await app.click('Marketing')
  await app.click('Continuar')
  let folderSent = false, linkSent = false
  for (let step = 2; step < 6 && !(folderSent && linkSent); step++) {
    await app.until(`document.querySelector('.interview')?.innerText.includes('Etapa ${step}')`, `etapa ${step}`, 90000); say(await app.ev(`return [...document.querySelectorAll('.interview fieldset')].map(f=>f.querySelector('legend').innerText+(f.querySelector('.filepick')?' [arquivo/pasta]':'')+(f.querySelector('.linkfield')?' [link]':'')).join(' | ')`))
    if (!folderSent && (await app.ev(`return !!document.querySelector('.interview .filepick')`))) { await app.click('Escolher pasta'); await app.until(`document.querySelector('.sent')?.innerText.includes('3 skills')`, 'pasta aceita'); folderSent = true; say('pasta enviada: ' + (await app.ev(`return document.querySelector('.sent').innerText`))) }
    const l = `[...document.querySelectorAll('.linkfield textarea')].at(-1)`
    if (!linkSent && (await app.ev(`return !!${l}`))) {
      await app.ev(`${l}.focus()`); await app.type('meu site'); await app.click('Continuar'); await app.until(`document.querySelector('.linkfield .err')`, 'link errado apontado'); await app.ev(`${l}.focus();${l}.select()`); await app.type('atelie-exemplo.com.br instagram.com/atelie.exemplo'); linkSent = true
    }
    await app.ev(`document.querySelector('.filepick,.linkfield')?.scrollIntoView({block:'center'})`); await shot(`50-etapa${step}`)
    if (!(folderSent && linkSent)) await app.click('Continuar')
  }
  assert.ok(folderSent, 'a entrevista pediu a pasta'); assert.ok(linkSent, 'a entrevista tem campo de link')
  await app.click('Montar a empresa agora'); await app.until(`document.querySelector('.big')`, 'proposta', 180000); for (let i = 0; i < 3; i++) await app.click('Continuar'); await app.until(`document.querySelector('.onboard h1')?.innerText.match(/falta|já tem/)&&!document.querySelector('.waiting')`, 'conexões', 90000); await shot('51-o-que-falta')
  await app.click('Continuar'); await app.click('css=.style:nth-child(2) [role=radio]'); await app.click('Escolher pasta e criar', 90000); await app.until(`window.atlasEngine?.debug().actors.length>1`, 'prédio', 90000)
  for (const s of ['legenda-instagram', 'roteiro-reels', 'calendario']) { const t = readFileSync(join(folder, `.claude/skills/${s}/SKILL.md`), 'utf8'); assert.ok(!t.includes('allowed-tools')) }
  assert.ok(existsSync(join(folder, '.claude/skills/legenda-instagram/referencias/tom.md'))); assert.match(readFileSync(join(folder, 'documentos/links.md'), 'utf8'), /atelie-exemplo\.com\.br[\s\S]*instagram\.com\/atelie\.exemplo/)
  say('skills na empresa: ' + (await app.ev(`const id=(await atlas.sessions())[0].id;return (await atlas.snapshot(id)).agents.map(a=>a.name+': '+a.skills.map(s=>s.name+(s.status==='missing'?' (falta)':'')).join(', ')).join(' | ')`)))
  await app.click('Chat Claude'); await app.until(`document.querySelector('.autonomy select')`); await picks(more); await app.click('Anexar'); await shot('52a-clipe'); await app.click('Pasta inteira'); await app.until(`document.querySelector('.composer .chips')?.innerText.includes('1 skill')`, 'pasta no chat'); await shot('52-pasta-no-chat')
  await app.ev(`document.querySelector('.composer textarea').focus()`); await app.type('Enviei mais uma skill. Você mesmo, sem delegar e sem gravar arquivos: use essa skill nova e escreva aqui uma frase curta de venda de uma caneca.'); await app.click('Enviar'); await app.until(`document.querySelector('[aria-label=Parar]')`, 'começar', 10000)
  let asked = 0; for (const end = Date.now() + 120000; Date.now() < end && (await app.ev(`return !!document.querySelector('[aria-label=Parar]')`)); await wait(400)) if (await app.ev(`return !!document.querySelector('.talk>.approval.pending')`)) { asked++; say('pediu aprovação: ' + (await app.ev(`return document.querySelector('.talk>.approval.pending').innerText.slice(0,200)`))); await wait(700); await app.click('css=.talk>.approval.pending .btn.primary') }
  assert.ok(existsSync(join(folder, '.claude/skills/assinatura/SKILL.md'))); const text = await app.ev(`return [...document.querySelectorAll('.msg.assistant')].at(-1).innerText`); say('resposta: ' + text.replace(/\s+/g, ' ')); assert.match(text, /Feito à mão em Olinda\./); assert.equal(asked, 0, 'usar uma skill não pede aprovação'); await shot('53-skill-usada')
  await picks(mine); await app.ev(`document.querySelector('.composer textarea').focus()`); await app.type('Teste: use pedir_documento com tipo link para pedir o link da minha loja. Quando chegar, só repita o link.'); await app.click('Enviar'); await app.until(`document.querySelector('.card .linkfield')`, 'cartão de link', 90000); await shot('54-cartao-link'); await app.ev(`document.querySelector('.card .linkfield textarea').focus()`); await app.type('loja-exemplo.com.br/canecas'); await app.click('Enviar link'); await app.until(`!document.querySelector('[aria-label=Parar]')&&[...document.querySelectorAll('.msg.assistant')].at(-1)?.innerText.includes('loja-exemplo.com.br/canecas')`, 'link recebido', 90000); say('link recebido pelo cartão')
  assert.deepEqual(app.errors, [])
} catch (e) { code = 1; console.log('FALHA', e.message, app.errors); await shot('falha-envios'); try { console.log(readFileSync(join(root, 'dados/logs/atlas.log'), 'utf8').slice(-1500)) } catch {} } finally { await app.close(); try { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) } catch {} }
console.log(code ? 'com falha' : 'tudo certo'); process.exit(code)
