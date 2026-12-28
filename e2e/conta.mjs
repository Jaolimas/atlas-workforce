/** Teste com a conta real do Claude deste computador (gasta um pouco do plano). Uso: npm run build && node e2e/conta.mjs [pasta para capturas] */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, wait } from './driver.mjs'

const root = mkdtempSync(join(tmpdir(), 'atlas-conta-')), folder = join(root, 'Empresa'), shots = process.argv[2], t0 = Date.now()
mkdirSync(folder); if (shots) mkdirSync(shots, { recursive: true })
const say = m => console.log(`  ${((Date.now() - t0) / 1000).toFixed(0).padStart(3)}s  ${m}`), shot = async n => { if (shots) { await wait(400); await app.shot(join(shots, n + '.jpg')) } }
async function main(code) {
  const [t] = await (await fetch('http://127.0.0.1:9352/json')).json(), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => (ws.onopen = r))
  await new Promise(res => { ws.onmessage = res; ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: `(()=>{const electron=process.getBuiltinModule('module').createRequire(process.execPath)('electron');${code}})()` } })) }); ws.close()
}
/** Um agente de verdade, em modo manual, que precisa de permissão para escrever. */
const agent = prompt => new Promise(done => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|ANTHROPIC)/i.test(k))), p = spawn(join(homedir(), '.local/bin/claude.exe'), ['-p', '--model', 'haiku', '--permission-mode', 'manual', '--strict-mcp-config', prompt], { cwd: folder, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }); let out = ''; p.stdout.on('data', d => (out += d)); p.once('close', () => done(out))
})
// Com ATLAS_EXE, testa o programa instalado até a escolha dos modelos (ele recusa o inspetor usado no resto).
const exe = process.env.ATLAS_EXE, app = await launch({ data: join(root, 'dados'), port: 9351, ...(exe ? { exe } : { inspect: 9352 }) })
let code = 0
try {
  await app.click('Usar minha conta', 15000); await app.until(`document.querySelector('.welcome')`); say('conta conectada')
  await app.click('Criar empresa'); await app.until(`document.querySelector('.origins')`); await shot('20-origem'); await app.click('Criar uma empresa do zero'); await app.until(`document.querySelector('.interview')`)
  const fill = (n, t) => app.ev(`document.querySelectorAll('.interview textarea')[${n}].focus()`).then(() => app.type(t))
  await fill(0, 'Uma empresa que analisa o meu currículo, encontra vagas e prepara as inscrições. No começo eu sou o único cliente.'); await fill(1, 'Eu mesmo, procurando emprego. Uso o Gmail e quero os agentes lendo as respostas das empresas.'); await app.click('Vendas'); await app.click('Atendimento e suporte'); await app.click('Automatizar a operação'); await shot('21-etapa1')
  await app.click('Continuar'); await app.until(`document.querySelectorAll('.interview fieldset').length&&document.querySelector('.interview .notice')`, 'segunda etapa', 90000); say('segunda etapa: ' + (await app.ev(`return document.querySelector('h1').innerText+' | '+[...document.querySelectorAll('legend')].map(x=>x.innerText).join(' | ')`)))
  assert.ok((await app.ev(`return document.querySelectorAll('.interview fieldset').length`)) <= 5)
  await app.ev(`document.querySelectorAll('.interview fieldset').forEach(f=>f.querySelector('.picks button')?.click())`); await shot('22-etapa2')
  await app.click('Montar a empresa agora'); await app.until(`document.querySelector('.big')`, 'proposta', 180000); say('empresa montada: ' + (await app.ev(`return document.querySelector('.big').value`)))
  await app.click('Continuar'); await app.until(`document.querySelector('.sheets')`); say('modelos: ' + (await app.ev(`return document.querySelector('.split aside').innerText.split('\\n')[0]`))); await app.click('css=.sheets summary'); await shot('23-fichas-escolhendo')
  await app.until(`document.querySelectorAll('.sheets .model.haiku,.sheets .model.sonnet,.sheets .model.opus').length===document.querySelectorAll('.sheets>li').length`, 'modelos', 90000); say('modelos escolhidos: ' + (await app.ev(`return [...document.querySelectorAll('.sheets summary')].map(x=>x.innerText.replace(/\\n+/g,' / ')).join(' | ')`))); await shot('24-fichas')
  if (!exe) {
  await main(`electron.dialog.showOpenDialog=async()=>({canceled:false,filePaths:[${JSON.stringify(folder)}]})`)
  await app.click('Continuar'); await app.click('Continuar'); await app.until(`document.querySelector('.onboard .connector')`, 'agente de conexões', 90000); say('o que falta: ' + (await app.ev(`return [...document.querySelectorAll('.onboard .connector')].map(x=>x.innerText.replace(/\\s+/g,' ').slice(0,150)).join(' | ')`))); await shot('24b-conexoes'); await app.click('Continuar'); await app.click('css=.style:nth-child(2) [role=radio]'); await app.click('Escolher pasta e criar'); await app.until(`window.atlasEngine?.debug().actors.length>1`, 'prédio', 30000)
  const mds = readdirSync(join(folder, '.claude/agents'), { recursive: true }).filter(f => f.endsWith('.md')); assert.ok(mds.length && mds.every(f => /^model: /m.test(readFileSync(join(folder, '.claude/agents', f), 'utf8')))); assert.ok(existsSync(join(folder, '.atlas/blueprint.md'))); say(`${mds.length} agentes criados, todos com modelo`)
  await app.click('Ligar tempo real'); await app.until(`document.querySelector('.statusbar').innerText.includes('CONECTADO')`)
  const see = f => `[...document.querySelectorAll('.approval.pending')].some(x=>x.innerText.includes('${f}'))`
  await app.click('Aprovações'); const yes = agent('Use a ferramenta Write para criar o arquivo sim.txt com o texto "aprovado". Faça uma só tentativa.'); await app.until(see('sim.txt'), 'pedido real', 60000); await shot('25-aprovacao-real'); await wait(3000); assert.ok(!existsSync(join(folder, 'sim.txt')), 'nada acontece antes da decisão'); await app.click('Aprovar'); await yes; assert.ok(existsSync(join(folder, 'sim.txt'))); say('aprovado no ATLAS: o agente criou o arquivo')
  const no = agent('Use a ferramenta Write para criar o arquivo nao.txt com o texto "x". Faça uma só tentativa. Se for recusado, repita o motivo recebido.'); await app.until(see('nao.txt'), 'segundo pedido', 60000); await wait(600); await app.click('Recusar'); await app.type('Prefiro sem este arquivo'); await app.click('Confirmar recusa'); const out = await no; assert.ok(!existsSync(join(folder, 'nao.txt'))); say('recusado no ATLAS: nada foi criado. O agente disse: ' + out.trim().slice(0, 160).replaceAll('\n', ' '))
  await app.click('Chat Claude'); await app.until(`document.querySelector('.autonomy select')`); await app.ev(`document.querySelector('.composer textarea').focus()`); await app.type('Em duas frases, sem usar ferramentas de escrita: quem faz parte da equipe e o que cada um faz?'); await app.click('Enviar'); await app.until(`document.querySelector('.msg.assistant')&&!document.querySelector('[aria-label=Parar]')`, 'chat', 60000); const reply = await app.ev(`return document.querySelector('.msg.assistant').innerText`); assert.ok(reply.length > 40 && !(await app.ev(`return !!document.querySelector('.msg .err')`)), reply); say('chat pela conta: ' + reply.slice(0, 140).replaceAll('\n', ' ')); await shot('26-chat')
  }
  assert.deepEqual(app.errors, [])
} catch (e) { code = 1; console.log('FALHA', e.message); await shot('falha-conta') } finally { await app.close(); try { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) } catch {} }
console.log(code ? 'com falha' : 'tudo certo'); process.exit(code)
