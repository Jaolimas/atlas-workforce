/** Gera os recursos derivados: miniaturas das referências e o ícone. Uso: npm run assets */
const { app, nativeImage, BrowserWindow } = require('electron')
const { readdirSync, writeFileSync, mkdirSync } = require('node:fs')
const { join } = require('node:path')
const root = join(__dirname, '..'), styles = { 'estilo1': 'startup', 'estilo 2': 'minimalista', 'estilo 3': 'empresarial', 'estilo 4': 'rural' }
app.disableHardwareAcceleration()
app.whenReady().then(async () => {
  mkdirSync(join(root, 'public', 'escritorios'), { recursive: true }); mkdirSync(join(root, 'build'), { recursive: true })
  for (const [folder, id] of Object.entries(styles)) for (let n = 1; n <= 3; n++) {
    const dir = join(root, 'escritorios', folder, `layout ${n}`), img = nativeImage.createFromPath(join(dir, readdirSync(dir).find(f => /\.(jpe?g|png)$/i.test(f))))
    writeFileSync(join(root, 'public', 'escritorios', `${id}-0${n}.jpg`), img.resize({ width: 1120, quality: 'best' }).toJPEG(84))
  }
  const win = new BrowserWindow({ width: 512, height: 512, show: false, frame: false, transparent: true, webPreferences: { offscreen: true } })
  const svg = require('node:fs').readFileSync(join(root, 'public', 'icon.svg'), 'utf8')
  await win.loadURL('data:text/html;base64,' + Buffer.from(`<style>*{margin:0;background:transparent;overflow:hidden}svg{width:512px;height:512px;display:block}</style>${svg}`).toString('base64'))
  await new Promise(r => setTimeout(r, 500))
  const shot = (await win.webContents.capturePage()).resize({ width: 512, height: 512, quality: 'best' })
  writeFileSync(join(root, 'build', 'icon.png'), shot.toPNG())
  // ICO com PNGs embutidos, aceito pelo Windows desde o Vista.
  const sizes = [16, 24, 32, 48, 64, 128, 256], png = sizes.map(s => shot.resize({ width: s, height: s, quality: 'best' }).toPNG())
  const head = Buffer.alloc(6 + 16 * sizes.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4)
  let at = head.length
  sizes.forEach((s, i) => { const o = 6 + i * 16; head[o] = s % 256; head[o + 1] = s % 256; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(png[i].length, o + 8); head.writeUInt32LE(at, o + 12); at += png[i].length })
  writeFileSync(join(root, 'build', 'icon.ico'), Buffer.concat([head, ...png]))
  app.quit()
}).catch(e => { console.error(e); app.exit(1) })
