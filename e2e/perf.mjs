/** Mede o aplicativo real com 10 andares e 110 personagens. Uso: node e2e/perf.mjs [executável] */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, wait } from './driver.mjs'
const data = mkdtempSync(join(tmpdir(), 'atlas-perf-')), t0 = Date.now(), app = await launch({ semConta: true, data, port: 9351, exe: process.argv[2], width: 1920, height: 1080 })
const ready = Date.now() - t0, bad = []
const check = (name, ok, value) => { if (!ok) bad.push(name); console.log(`${ok ? '  ok ' : 'FALHA'} ${name}: ${value}`) }
const demo = async n => { await app.click(n ? 'Nova empresa' : 'Criar empresa'); await app.click('Abrir demonstração'); await app.until(`document.querySelector('.big')`); for (let i = 0; i < 3; i++) await app.click('Continuar'); await app.click(`css=.style:nth-child(${n + 1}) [role=radio]`); await app.click('Criar empresa'); await app.until(`window.atlasEngine?.debug().actors.length===110`) }
/** Intervalos entre quadros do navegador, em ms, durante s segundos; move=true gira e aproxima sem parar. */
const frames = (s, move) => app.ev(`const e=atlasEngine,d=[];let l=performance.now(),k=0;const end=l+${s * 1000};await new Promise(r=>{const f=t=>{const n=performance.now();d.push(n-l);l=n;if(${move}){k++;e.panBy(Math.sin(k/20)*6,Math.cos(k/20)*4);if(k%45===0)e.rotate(1)}n<end?requestAnimationFrame(f):r()};requestAnimationFrame(f)});d.shift();d.sort((a,b)=>a-b);return{fps:1000/(d.reduce((a,b)=>a+b)/d.length),p99:d[Math.floor(d.length*.99)]}`)
try {
  await demo(0); console.log(`      abertura até a interface: ${ready} ms`); await wait(2500)
  for (const [key, name] of [['1', 'prédio'], ['2', 'andar'], ['3', 'global']]) {
    await app.key(key, 'Digit' + key); await wait(1200)
    for (const move of [false, true]) { const f = await frames(3, move); check(`${name}${move ? ', câmera em movimento' : ''}`, f.fps > 50 && f.p99 < 50, `${f.fps.toFixed(0)} FPS, p99 ${f.p99.toFixed(1)} ms`) }
    await app.key('r', 'KeyR')
  }
  const gpu = await app.ev(`const i=atlasEngine.debug().info;return i`); console.log('      ', JSON.stringify(gpu))
  await demo(1); await demo(2); await app.click('Configurações'); await wait(1500); const txt = await app.ev(`return document.querySelector('dialog,[role=dialog]').innerText`); console.log('      CPU por quadro:', /CPU por quadro\s+([\d.]+ ms)/.exec(txt)?.[1]); await app.key('Escape')
  const tabs = `[...document.querySelectorAll('.titlebar button')].filter(b=>/demonstra/i.test(b.innerText))`
  const cycle = async n => { for (let i = 0; i < n; i++) { await app.key(String(i % 3 + 1), 'Digit' + (i % 3 + 1), 2); await wait(350) } await app.cmd('HeapProfiler.collectGarbage'); return app.ev(`const i=atlasEngine.debug().info;return{heap:performance.memory.usedJSHeapSize/1048576,geometries:i.geometries,textures:i.textures}`) }
  const a = await cycle(12), b = await cycle(24)
  check('memória após 24 trocas de sessão', b.heap - a.heap < 12, `${a.heap.toFixed(1)} → ${b.heap.toFixed(1)} MB`); check('objetos na GPU estáveis', b.geometries <= a.geometries && b.textures <= a.textures, `${a.geometries}/${a.textures} → ${b.geometries}/${b.textures}`)
  const ev = await app.ev(`const s=(await atlas.sessions())[0],t=performance.now(),r=await atlas.events(s.id,{});return{ms:performance.now()-t,n:r.items.length,total:r.total}`); check('consulta do histórico', ev.ms < 100, `${ev.ms.toFixed(1)} ms, ${ev.n} por página`)
  check('sem erros', !app.errors.length, app.errors.length)
} finally { await app.close(); try { rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) } catch {} }
process.exit(bad.length ? 1 : 0)
