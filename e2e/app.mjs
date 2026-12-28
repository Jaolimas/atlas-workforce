/** Teste de ponta a ponta no aplicativo real. Uso: npm run build && node e2e/app.mjs [pasta para capturas] */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, wait } from './driver.mjs'
import { fixture } from './fixture.mjs'

const root = mkdtempSync(join(tmpdir(), 'atlas-e2e-')), data = join(root, 'dados'), project = join(root, 'Padaria Aurora'), shots = process.argv[2]
fixture(project); if (shots) mkdirSync(shots, { recursive: true })
// Imita só a linha de comando de login do Claude Code: este teste nunca usa a conta de ninguém. O teste com conta real é e2e/conta.mjs.
const cli = join(root, 'cli.js'); writeFileSync(cli, `const fs=require('fs'),f=__dirname+'/logado',a=process.argv.slice(2).join(' ');if(a.startsWith('auth status'))console.log(JSON.stringify({loggedIn:fs.existsSync(f),subscriptionType:'pro',email:'pessoa@exemplo.com'}));else if(a==='auth login --claudeai'){console.log('https://claude.com/cai/oauth/authorize?code=true\\n');setTimeout(()=>fs.writeFileSync(f,''),2500)}`)
let ok = 0, failed = 0, app
const test = async (name, fn) => { const t = Date.now(); try { await fn(); ok++; console.log(`  ok  ${name} (${Date.now() - t} ms)`) } catch (e) { failed++; console.log(`FALHA ${name}\n      ${String(e.message).split('\n').slice(0, 6).join('\n      ')}`); if (shots) await app.shot(join(shots, `falha-${failed}.jpg`)).catch(() => {}) } }
const shot = async n => { if (shots) { await wait(450); await app.shot(join(shots, n + '.jpg')) } }
/** Só o teste troca as janelas nativas e a API: isso é feito de fora, pelo inspetor do Node. */
async function main(port, code) {
  const [t] = await (await fetch(`http://127.0.0.1:${port}/json`)).json(), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => (ws.onopen = r))
  const r = await new Promise(res => { ws.onmessage = m => res(JSON.parse(m.data)); ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: `(async()=>{const electron=process.getBuiltinModule('module').createRequire(process.execPath)('electron');${code}})()`, awaitPromise: true, returnByValue: true } })) }); ws.close()
  if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result.result.value
}
const start = async () => { app = await launch({ data, port: 9341, inspect: 9342, env: { ATLAS_CLAUDE_PATH: cli } }); await app.until(`!document.querySelector('#splash:not(.off)')`) }
const snap = i => app.ev(`const s=(await atlas.sessions())[${i}];return atlas.snapshot(s.id)`)
const visuals = () => app.ev(`return Object.fromEntries(atlasEngine.debug().actors.map(a=>[a.id,a.visual]))`)

await start()
await shot('00-inicio')
try {
  let bakery, hook
  await test('no primeiro uso pede a conta do Claude, pelo login oficial', async () => {
    await app.until(`document.querySelector('.first .connect')`); await app.click('Entrar com minha conta do Claude'); await app.until(`document.querySelector('.first a.btn')?.href.startsWith('https://claude.com/')`); await shot('00b-login')
    await app.until(`document.querySelector('.welcome')`); const c = await app.ev(`return atlas.claudeStatus()`); assert.deepEqual([c.source, c.plan, c.configured], ['account', 'pro', true]); assert.ok(!JSON.stringify([c, await app.ev(`return atlas.claudeAccount()`)]).includes('exemplo.com')); await shot('00c-boas-vindas')
  })
  await test('importa um projeto do disco com as quatro perguntas', async () => {
    await main(9342, `electron.dialog.showOpenDialog=async()=>({canceled:false,filePaths:[${JSON.stringify(project)}]})`)
    await app.click('Criar empresa'); await app.click('Escolher pasta'); await app.until(`document.querySelector('.big')?.value`)
    assert.equal(await app.ev(`return document.querySelector('.big').value`), 'Padaria Aurora')
    await app.click('Continuar'); await app.until(`document.querySelector('h1').innerText.includes('5 agentes')`); await shot('01-agentes')
    await app.click('Continuar'); await shot('02-departamentos'); await app.click('Mais departamentos'); assert.equal(await app.ev(`return document.querySelector('output').innerText`), '3'); await app.click('Menos departamentos')
    await app.click('Continuar'); await app.click('css=.style:nth-child(4) [role=radio]'); await shot('03-estilo'); await app.click('Criar empresa')
    await app.until(`window.atlasEngine?.debug().actors.length===5`, 'cinco personagens'); bakery = await snap(0)
    assert.deepEqual(bakery.agents.map(a => a.key).sort(), ['atendente', 'claude:main', 'estoquista', 'gerente-vendas', 'padeiro']); assert.equal(bakery.departments.length, 2); assert.equal(bakery.departments[0].officeModel, 'rural-01')
  })
  await test('avisa que o tempo real está desligado e liga só com o clique', async () => {
    const file = join(project, '.claude', 'settings.local.json'); assert.ok(!existsSync(file)); assert.ok((await app.ev(`return document.body.innerText`)).includes('Tempo real desligado'))
    await app.click('Ligar tempo real'); await app.until(`document.querySelector('.statusbar').innerText.includes('CONECTADO')`)
    hook = JSON.parse(readFileSync(file, 'utf8')).hooks.UserPromptSubmit[0].hooks[0].url
  })
  const id = k => bakery.agents.find(a => a.key === k).id, post = b => fetch(hook, { method: 'POST', body: JSON.stringify({ session_id: 's', prompt_id: 'p', ...b }) })
  await test('um evento do Claude Code põe o personagem para trabalhar', async () => {
    await post({ hook_event_name: 'UserPromptSubmit', prompt: 'Prepare o pedido do Bento' }); await post({ hook_event_name: 'PreToolUse', tool_name: 'Agent', tool_use_id: 'u', tool_input: { subagent_type: 'atendente', description: 'Registrar pedido de centeio' } }); await post({ hook_event_name: 'SubagentStart', agent_id: 'x', agent_type: 'atendente' })
    await app.until(`[...document.querySelectorAll('.panel .row')].some(r=>r.innerText.includes('Registrar pedido de centeio'))`, 'tarefa no painel'); await app.until(`atlasEngine.visualOf('${id('atendente')}')==='WORKING'`, 'personagem trabalhando', 25000)
    const v = await visuals(); assert.equal(v[id('claude:main')], 'WAITING'); assert.notEqual(v[id('padeiro')], 'WORKING'); await shot('04-trabalhando')
  })
  await test('aprovar e recusar mostram o pedido inteiro e respondem ao Claude', async () => {
    const sub = { agent_id: 'x', agent_type: 'atendente' }
    await post({ ...sub, hook_event_name: 'PreToolUse', tool_name: 'Write', tool_use_id: 'w', tool_input: { file_path: 'pedidos.md' } }); const text = 'Pedido do Bento\n'.repeat(30) + 'ÚLTIMA LINHA', ask = i => post({ ...sub, hook_event_name: 'PermissionRequest', tool_name: 'Write', tool_input: { file_path: 'pedidos.md', content: i } }).then(r => r.json()), first = ask(text)
    await app.until(`document.querySelector('.side em')?.innerText==='1'`); await app.click('Aprovações'); await app.until(`document.querySelector('.approval.pending .content pre')`); assert.equal(await app.ev(`return document.querySelector('.approval.pending .content pre').textContent`), text); await shot('05-aprovacao')
    await wait(500); await app.click('Aprovar'); assert.equal((await first).hookSpecificOutput.decision.behavior, 'allow'); await app.until(`document.querySelector('.approval.approved')&&!document.querySelector('.approval.pending')`)
    await post({ ...sub, hook_event_name: 'PostToolUse', tool_name: 'Write', tool_use_id: 'w', tool_input: {} })
    const second = ask('outro'); await app.until(`document.querySelector('.approval.pending .content pre')`); await wait(600); await app.click('Recusar'); await app.until(`document.activeElement?.tagName==='TEXTAREA'`); await app.type('Falta o preço'); await shot('05b-recusa'); await app.click('Confirmar recusa'); assert.match((await second).hookSpecificOutput.decision.message, /Falta o preço/); await app.until(`document.querySelector('.approval.denied')`)
    await post({ ...sub, hook_event_name: 'SubagentStop', last_assistant_message: 'Pedido registrado.' }); await app.until(`!document.querySelector('.side em')`)
  })
  await test('clique abre o agente com perfil, tarefas, skills e memória reais', async () => {
    await app.click('Agentes'); await app.ev(`const i=document.querySelector('.search input');i.focus()`); await app.type('atendente'); await app.until(`document.querySelectorAll('.panel .row').length===1`); await app.click('css=.panel .row'); await app.until(`document.querySelector('.drawer h2')`)
    await app.click('Tarefas'); await app.until(`document.querySelector('.task.completed')?.innerText.includes('Registrar pedido de centeio')`); await app.click('Skills'); await app.until(`document.querySelector('.skill')?.innerText.includes('precos')`)
    await app.click('Memória'); await app.until(`document.querySelector('.drawer .prose strong')?.innerText==='pão de centeio'`); assert.equal(await app.ev(`return document.querySelectorAll('.drawer [role=tabpanel] :is(textarea,input,[contenteditable])').length`), 0); await shot('06-memoria')
  })
  await test('botão direito move só o personagem e não altera a tarefa', async () => {
    await app.click('Ver no andar'); await app.wait(1500)
    const a = id('atendente'), before = await snap(0), from = await app.ev(`return atlasEngine.debug().actors.find(x=>x.id==='${a}')`)
    const spot = await app.ev(`const e=atlasEngine,f=e.floors[${from.floor}],n=f.plan.nav;for(let k=0;k<4000;k++){const p=n.center((k*379)%n.free.length);if(!n.isFree(p.x,p.z)||Math.hypot(p.x-${from.x},p.z-${from.z})<3)continue;const s=e.project(f.group.position.x+p.x,0+f.group.position.y,f.group.position.z+p.z);if(document.elementFromPoint(s.x,s.y)?.tagName==='CANVAS'&&!e.pickActor(s.x,s.y)&&!f.plan.spots.some(q=>Math.hypot(q.x-p.x,q.z-p.z)<.8))return{...s,wx:p.x,wz:p.z}}`)
    await app.clickAt(spot.x, spot.y, 'right'); await shot('07-destino'); await app.until(`(()=>{const p=atlasEngine.debug().actors.find(x=>x.id==='${a}');return Math.hypot(p.x-${spot.wx},p.z-${spot.wz})<.5})()`, 'chegada ao destino', 25000)
    const after = await snap(0); assert.deepEqual(after.agents, before.agents); assert.deepEqual(after.status, before.status)
  })
  await test('o exemplo de docs/EVENTOS.md funciona como está escrito', async () => {
    const url = await app.ev(`return atlas.endpoint('${bakery.session.id}')`), code = /```powershell\r?\n([\s\S]*?)```/.exec(readFileSync(new URL('../docs/EVENTOS.md', import.meta.url), 'utf8'))[1].replace('ENDERECO_COPIADO', url)
    const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', code], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr)
    const st = (await snap(0)).status.find(x => x.agentId === id('atendente')); assert.equal(st.state, 'working'); assert.equal(st.task, 'Registrar pedido')
    assert.equal((await fetch(url, { method: 'POST', body: JSON.stringify({ id: 'pedido-1-fim', agentKey: 'atendente', type: 'task.completed', payload: { taskId: 'pedido-1' } }) })).status, 204); assert.equal((await snap(0)).status.find(x => x.agentId === id('atendente')).state, 'idle')
  })
  await test('atalhos, giro, zoom e três modos', async () => {
    await app.ev(`document.querySelector('canvas').focus()`); const mode = () => app.ev(`return atlasEngine.debug().mode`)
    await app.key('1', 'Digit1'); assert.equal(await mode(), 'building'); await app.key('3', 'Digit3'); assert.equal(await mode(), 'global'); await app.key('2', 'Digit2'); assert.equal(await mode(), 'floor')
    await wait(1200); const c0 = await app.ev(`return atlasEngine.debug().cam`); await app.key('e', 'KeyE'); await app.key('+', 'Equal', 0, 187); await wait(900); const c1 = await app.ev(`return atlasEngine.debug().cam`); assert.ok(Math.abs(c1.az - c0.az - Math.PI / 2) < 0.05); assert.ok(c1.zoom > c0.zoom * 1.15); await shot('08-girado'); await app.key('r', 'KeyR'); await wait(900); assert.ok(Math.abs((await app.ev(`return atlasEngine.debug().cam`)).zoom - c0.zoom) < 0.5)
    await app.key('Escape')
  })
  await test('a etiqueta do personagem não fica sob os painéis', async () => {
    await app.ev(`if(!document.querySelector('.search'))document.querySelector('.side button:nth-of-type(4)').click()`); await app.click('css=.panel .row'); await app.until(`document.querySelector('.drawer h2')`); await wait(1200)
    const r = await app.ev(`const e=atlasEngine,out=[];for(const a of e.debug().actors){const p=e.screenOf(a.id);if(!p)continue;document.querySelector('canvas').dispatchEvent(new PointerEvent('pointermove',{clientX:p.x,clientY:p.y+30,bubbles:true,pointerId:1}));await new Promise(r=>setTimeout(r,120));const t=document.querySelector('.tip')?.getBoundingClientRect(),d=document.querySelector('.drawer').getBoundingClientRect();if(t)out.push(t.right<=d.left)}return out`)
    assert.ok(r.length > 0, 'nenhuma etiqueta apareceu'); assert.ok(r.every(Boolean)); await shot('08b-etiqueta'); await app.key('Escape'); await app.key('Escape')
  })
  await test('a interface não tem como escrever: canais, Node e rede bloqueados', async () => {
    const r = await app.ev(`const s=(await atlas.sessions())[0];const no=async f=>{try{await f();return 'passou'}catch(e){return e.message}};return{node:typeof require+typeof process,keys:Object.keys(atlas).filter(k=>/create|update|delete|edit|write|set/i.test(k)),commit:await no(()=>atlas.commit(s.id,{name:'x',description:'',style:'rural',departments:[{name:'a',managerKey:null,agentKeys:['atendente']}]})),bad:await no(()=>atlas.snapshot({$ne:1})),net:await no(()=>fetch('https://example.com')),inline:(()=>{const e=document.createElement('script');e.textContent='window.pwned=1';document.head.append(e);return typeof window.pwned})()}`)
    assert.equal(r.node, 'undefinedundefined'); assert.deepEqual(r.keys.sort(), ['createDraft', 'updateState', 'updateCheck', 'updateDownload', 'updateInstall', 'setHooks', 'setPrefs'].sort()); assert.match(r.commit, /já foi criada/); assert.equal(r.bad, 'Pedido inválido.'); assert.notEqual(r.net, 'passou'); assert.equal(r.inline, 'undefined'); app.errors.splice(0)
  })
  await test('chat em streaming com a API simulada; a chave fica cifrada', async () => {
    const key = 'sk-ant-teste-e2e-0001-nao-e-real'
    await main(9342, `globalThis.__calls=[];const real=globalThis.fetch;globalThis.fetch=async(u,o)=>{const url=String(u?.url??u);if(!url.startsWith('https://api.anthropic.com'))return real(u,o);const h=new Headers(o?.headers??u.headers);if(h.get('authorization')!=='Bearer ${key}'&&h.get('x-api-key')!=='${key}')return new Response('{"type":"error","error":{"type":"authentication_error","message":"x"}}',{status:401,headers:{'content-type':'application/json'}});if(url.includes('/models'))return new Response('{"data":[],"has_more":false}',{headers:{'content-type':'application/json'}});const body=JSON.parse(o.body);globalThis.__calls.push(body);const first=globalThis.__calls.length===1,enc=new TextEncoder();const ev=(t,d)=>enc.encode('event: '+t+'\\ndata: '+JSON.stringify({type:t,...d})+'\\n\\n');return new Response(new ReadableStream({async start(c){c.enqueue(ev('message_start',{message:{id:'m',type:'message',role:'assistant',model:body.model,content:[],stop_reason:null,stop_sequence:null,usage:{input_tokens:1,output_tokens:1}}}));if(first){c.enqueue(ev('content_block_start',{index:0,content_block:{type:'tool_use',id:'t1',name:'visao_geral',input:{}}}));c.enqueue(ev('content_block_delta',{index:0,delta:{type:'input_json_delta',partial_json:'{}'}}))}else{c.enqueue(ev('content_block_start',{index:0,content_block:{type:'text',text:''}}));for(const w of ['São **5 agentes**',' na Padaria Aurora.',' O atendente concluiu uma tarefa.']){c.enqueue(ev('content_block_delta',{index:0,delta:{type:'text_delta',text:w}}));await new Promise(r=>setTimeout(r,350))}}c.enqueue(ev('content_block_stop',{index:0}));c.enqueue(ev('message_delta',{delta:{stop_reason:first?'tool_use':'end_turn',stop_sequence:null},usage:{output_tokens:5}}));c.enqueue(ev('message_stop',{}));c.close()}}),{headers:{'content-type':'text/event-stream'}})}`)
    await app.click('Configurações'); await app.until(`document.querySelector('.settings')?.innerText.includes('plano Pro')`); await shot('08c-configuracoes'); await app.click('Desconectar'); await app.until(`document.querySelector('.settings .connect')`); await app.key('Escape'); await app.until(`!document.querySelector('.settings')`)
    await app.click('Chat Claude'); await app.click('Usar uma chave da API'); await app.ev(`document.querySelector('.connect input').focus()`); await app.type('sk-ant-chave-errada-000000'); await app.click('Conectar'); await app.until(`document.querySelector('.connect .err')`)
    await app.ev(`const i=document.querySelector('.connect input');i.focus();i.select()`); await app.type(key); await app.click('Conectar'); await app.until(`document.querySelector('.composer')`, 'compositor')
    await app.click('Quem está trabalhando agora'); await app.until(`document.querySelector('.msg.assistant strong')?.innerText==='5 agentes'`, 'texto parcial'); assert.ok(await app.ev(`return !!document.querySelector('[aria-label=Parar]')`), 'botão parar durante a resposta')
    await app.until(`document.querySelector('.msg.assistant').innerText.includes('concluiu uma tarefa') && !document.querySelector('[aria-label=Parar]')`); assert.equal(await app.ev(`return document.querySelector('.msg.assistant').innerText.trim()`), 'São 5 agentes na Padaria Aurora. O atendente concluiu uma tarefa.'); await shot('09-chat')
    assert.equal(await main(9342, `return JSON.stringify(globalThis.__calls[1].messages).includes('Padaria Aurora')`), true)
    const scan = d => readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? scan(join(d, e.name)) : [join(d, e.name)])); const leaks = scan(data).filter(f => { try { return readFileSync(f).includes(key) || readFileSync(f).includes(Buffer.from(key, 'utf16le')) } catch { return false } }); assert.deepEqual(leaks, [], 'a chave não pode aparecer em texto puro'); assert.ok(existsSync(join(data, 'claude.key')))
    assert.ok(!(await app.ev(`return JSON.stringify({...localStorage})+JSON.stringify(await atlas.claudeStatus())`)).includes(key)); await app.key('Escape'); await app.key('Escape')
  })
  await test('o botão de atualização busca, baixa e confere, e só instala depois do sim', async () => {
    const file = 'conteudo de teste', sha = createHash('sha256').update(file).digest('hex'), name = 'ATLAS-Setup-9.9.9.exe'
    await main(9342, `const prev=globalThis.fetch;globalThis.fetch=async(u,o)=>{const url=String(u?.url??u);if(url.startsWith('https://api.github.com/'))return new Response(JSON.stringify([{tag_name:'v9.9.9',draft:false,prerelease:false,assets:[{name:'${name}',size:${file.length},digest:'sha256:${sha}',browser_download_url:'https://github.com/Jaolimas/atlas-workforce/releases/download/v9.9.9/${name}'}]}]));if(url.startsWith('https://github.com/'))return new Response('${file}');return prev(u,o)}`)
    const place = await app.ev(`const r=document.querySelector('.side .update').getBoundingClientRect();return{x:r.x,b:innerHeight-r.bottom}`); assert.ok(place.x < 40 && place.b < 40, 'fica no canto inferior esquerdo')
    await app.click('Buscar atualização'); await app.click('Baixar versão 9.9.9'); await app.click('Reiniciar e atualizar'); await app.until(`document.querySelector('dialog')?.innerText.includes('9.9.9')`); await shot('09b-atualizar'); await app.click('Depois'); assert.ok(existsSync(join(data, 'atualizacao', name)))
  })
  await test('duas demonstrações completam as três sessões, isoladas entre si', async () => {
    for (const n of [2, 3]) {
      await app.click('Nova empresa'); await app.click('Abrir demonstração'); await app.until(`document.querySelector('.big')`); await app.ev(`document.querySelector('.big').select()`); await app.type(`Demo ${n}`); await app.click('Continuar'); await app.click('Continuar'); await app.click('Continuar'); await app.click(`css=.style:nth-child(${n}) [role=radio]`); await app.click('Criar empresa'); await app.until(`window.atlasEngine?.debug().actors.length===110`, '110 personagens')
    }
    assert.equal((await app.ev(`return atlas.sessions()`)).length, 3); assert.match(await app.ev(`try{await atlas.createDraft();return 'passou'}catch(e){return e.message}`), /até 3/)
    assert.ok(!(await app.ev(`return !!document.querySelector('.titlebar [aria-label="Nova empresa"]')`))); assert.ok(await app.ev(`return document.querySelector('.demo-badge')?.innerText==='DEMONSTRAÇÃO'`))
    const [a, b] = [await snap(1), await snap(2)]; assert.equal(a.agents.filter(x => b.agents.some(y => y.id === x.id)).length, 0); await shot('10-dez-andares')
    await app.click('Padaria Aurora'); await app.until(`atlasEngine.debug().actors.length===5`); assert.ok(!(await app.ev(`return !!document.querySelector('.demo-badge')`)))
  })
  const errors = [...app.errors]; await app.close()
  await test('ao fechar, os avisos saem do projeto; ao reabrir, tudo volta', async () => {
    assert.ok(!readFileSync(join(project, '.claude', 'settings.local.json'), 'utf8').includes('/hooks/')); await start(); await app.until(`window.atlasEngine?.debug().actors.length===5`, 'última sessão aberta')
    const again = await snap(0); assert.deepEqual(again.agents, bakery.agents); assert.ok(readFileSync(join(project, '.claude', 'settings.local.json'), 'utf8').includes('/hooks/')); assert.equal((await app.ev(`return atlas.claudeStatus()`)).configured, true)
  })
  await test('remover uma sessão pede confirmação e não toca nos arquivos', async () => {
    await app.click('Sessões'); await app.click('Remover Padaria Aurora'); await app.click('Manter'); assert.equal((await app.ev(`return atlas.sessions()`)).length, 3); await app.click('Remover Padaria Aurora'); await shot('11-remover'); await app.click('Remover do ATLAS'); await app.until(`document.querySelectorAll('.session').length===2`); assert.ok(existsSync(join(project, '.claude', 'agents', 'vendas', 'atendente.md')))
  })
  await test('nenhum erro na interface', async () => assert.deepEqual([...errors, ...app.errors], []))
} finally { await app.close(); try { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) } catch {} }
console.log(`\n${ok} aprovados, ${failed} com falha`); process.exit(failed ? 1 : 0)
