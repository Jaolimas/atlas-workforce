import { app, BrowserWindow, dialog, ipcMain, Menu, protocol, net, safeStorage, session, shell } from 'electron'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, join, relative, resolve, isAbsolute } from 'node:path'
import { pathToFileURL } from 'node:url'
import { ChatService, type Attachment, type KeyStore } from '../core/chat/chat'
import { ClaudeAccount, findClaude } from '../core/claude/account'
import { Conductor } from '../core/company/conductor'
import { canOpen, DOC_TYPES, locate, MAX_DOC, viewDocument } from '../core/company/documents'
import { mediaResponse } from '../core/company/media'
import { pickedFolder } from '../core/company/folders'
import { backupDatabase, openDatabase } from '../core/db'
import { initLogger, log } from '../core/logger'
import { ConnectionHub } from '../core/mcp/hub'
import type { SecretStore } from '../core/mcp/oauth'
import { Repository } from '../core/repository'
import { listClaudeSessions } from '../core/runtimes/claudeRuntime'
import { schemas } from '../core/schemas'
import { AtlasService, UserError } from '../core/service'
import { Updater } from '../core/updater'
import { Browser } from './browser'
import { CHANNELS, type AtlasApi, type AtlasEvents, type IpcResult } from '../shared/ipc'

const ROOT = join(import.meta.dirname, '..')
const ORIGIN = 'atlas://app'
if (process.env.ATLAS_DATA_DIR) app.setPath('userData', resolve(process.env.ATLAS_DATA_DIR))
app.setName('ATLAS')
app.setAppUserModelId('dev.atlas.workforce')
protocol.registerSchemesAsPrivileged([{ scheme: 'atlas', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }])

let win: BrowserWindow | null = null
let svc: AtlasService | null = null

/** Chave cifrada pelo cofre do sistema (DPAPI no Windows). Nunca vai para o banco, o log ou a interface. */
function keyStore(file: string): KeyStore {
  return {
    get: async () => { if (!existsSync(file)) return null; try { return (await safeStorage.decryptStringAsync(readFileSync(file))).result } catch (e) { log('warn', 'Chave ilegível neste usuário do Windows', e); return null } },
    set: async key => { if (!(await safeStorage.isAsyncEncryptionAvailable())) throw new UserError('O cofre de credenciais do sistema não está disponível.'); writeFileSync(file, await safeStorage.encryptStringAsync(key), { mode: 0o600 }) },
    clear: async () => rmSync(file, { force: true }),
  }
}

/** Um arquivo cifrado por conexão. Os nomes vêm do catálogo, nunca da tela. */
function vault(dir: string): SecretStore {
  const at = (n: string) => { if (!/^[a-z0-9]+$/.test(n)) throw new Error('Nome inválido'); mkdirSync(dir, { recursive: true }); return keyStore(join(dir, `${n}.key`)) }
  return { get: n => at(n).get(), set: (n, v) => at(n).set(v), clear: n => at(n).clear() }
}

const push = <K extends keyof AtlasEvents>(name: K, v: AtlasEvents[K]) => { if (win && !win.isDestroyed()) win.webContents.send(`atlas:on:${name}`, v) }

function registerApi(s: AtlasService, chat: ChatService, updater: Updater, recovered: string | null, conductor: Conductor, hub: ConnectionHub, browser: Browser) {
  // O caminho dos arquivos escolhidos fica aqui: a interface conhece só um código.
  const files = new Map<string, Attachment & { path: string }>()
  const taken = (tokens: string[]) => { const f = tokens.map(t => files.get(t)).filter(f => !!f); tokens.forEach(t => files.delete(t)); return f }
  const pick = async (title: string, extensions: string[], max: number) => {
    const r = await dialog.showOpenDialog(win!, { title, properties: ['openFile', 'multiSelections'], filters: [{ name: 'Documentos', extensions }] })
    return r.canceled ? [] : r.filePaths.slice(0, 10).map(p => {
      const size = statSync(p).size
      if (size > max) throw new UserError(`"${basename(p)}" passa de ${max / 1_000_000} MB.`)
      const token = randomUUID(); files.set(token, { name: basename(p), path: p }); return { token, name: basename(p), size }
    })
  }
  const api: AtlasApi = {
    sessions: async () => s.sessions(), createDraft: async () => s.createDraft(), snapshot: async id => s.snapshot(id),
    removeSession: async id => { chat.cancel(id, 'consult'); chat.cancel(id, 'design'); chat.interviewCancel(id); s.removeSession(id); await browser.forget(id).catch(e => log('warn', 'Dados do navegador não apagados', e)) },
    events: async (id, q) => s.events(id, q), tasks: async (id, a) => s.tasks(id, a), approvals: async id => s.approvals(id), memory: async (id, a) => s.memory(id, a), decide: async (id, a, d, note) => s.decide(id, a, d, note),
    interview: async id => chat.interview(id), interviewAnswer: async (id, a, f) => chat.interviewAnswer(id, a, f), interviewBack: async id => chat.interviewBack(id), interviewCancel: async id => chat.interviewCancel(id),
    routeModels: async id => { chat.startRouting(id); const p = s.proposal(id); if (!p) throw new UserError('Não há proposta para analisar.'); return p },
    pickProject: async (id, user) => {
      const r = await dialog.showOpenDialog(win!, { title: 'Escolha a pasta do projeto', properties: ['openDirectory'] })
      return r.canceled ? null : s.proposeFromProject(id, r.filePaths[0], user)
    },
    // A interface manda só o ID da sessão; a pasta sai da lista oficial, nunca de um texto vindo da tela.
    proposeFromClaudeSession: async (id, claudeId, user) => {
      const info = (await listClaudeSessions(300)).find(x => x.id === claudeId)
      if (!info?.projectPath || !existsSync(info.projectPath)) throw new UserError('A pasta desta sessão não existe mais neste computador.')
      return s.proposeFromProject(id, info.projectPath, user)
    },
    rescanProject: async (id, user) => { const p = s.proposal(id)?.projectPath; if (!p) throw new UserError('Não há projeto para reler.'); return s.proposeFromProject(id, p, user) },
    proposeDemo: async id => s.proposeDemo(id), proposal: async id => s.proposal(id), suggestDepartments: async id => chat.suggestDepartments(id),
    commit: async (id, input) => {
      const p = s.proposal(id)
      let folder: string | null = null
      if (p?.runtime === 'claude' && !p.projectPath) {
        const r = await dialog.showOpenDialog(win!, { title: 'Escolha uma pasta vazia para o projeto da empresa', buttonLabel: 'Criar aqui', properties: ['openDirectory', 'createDirectory'] })
        if (r.canceled) return null
        folder = r.filePaths[0]
        await chat.routed(id)
      }
      s.commit(id, input, folder); await s.deliver(id)
      return s.snapshot(id)
    },
    claudeSessions: async () => (await listClaudeSessions()).filter(x => x.projectPath && existsSync(x.projectPath)),
    setHooks: async (id, on) => s.setHooks(id, on), endpoint: async id => s.endpoint(id),
    claudeStatus: async () => chat.status(), claudeUsage: async force => chat.usage(force), claudeAccount: async () => chat.accountInfo(), claudeLogin: async () => { const r = await chat.login(u => push('loginUrl', u)); win?.focus(); return r }, claudeLoginCancel: async () => chat.cancelLogin(), claudeConnect: async k => chat.connect(k), claudeDisconnect: async () => chat.disconnect(), claudeModel: async m => { chat.setModel(m as never); return chat.status() },
    chatHistory: async (id, c) => chat.history(id, c), chatCancel: async (id, c) => chat.cancel(id, c), chatClear: async (id, c) => chat.clear(id, c),
    sessionMemory: async id => s.sessionMemory(id), openSessionMemory: async id => { const e = await shell.openPath(s.sessionMemory(id).path); if (e) shell.showItemInFolder(s.memoryFile(id)) },
    chatSend: async (id, c, text, tokens) => {
      const attached = tokens.map(t => files.get(t)).filter(f => !!f)
      if (!text.trim() && !attached.length) throw new UserError('Escreva uma mensagem.')
      const m = await chat.send(id, c, text.trim(), attached); taken(tokens)
      return m
    },
    pickTextFiles: () => pick('Anexar arquivos de texto', ['txt', 'md', 'json', 'csv', 'yaml', 'yml', 'html', 'docx'], 1_000_000),
    pickFolder: async () => {
      const r = await dialog.showOpenDialog(win!, { title: 'Enviar uma pasta inteira', buttonLabel: 'Enviar pasta', properties: ['openDirectory', 'multiSelections'] })
      const out = []; if (!r.canceled) for (const p of r.filePaths) { const f = await pickedFolder(p), token = randomUUID(); files.set(token, f); out.push({ token, name: f.name, size: 0, detail: f.about.detail }) }
      return out
    },
    pickDocuments: () => pick('Enviar documentos', DOC_TYPES, MAX_DOC),
    company: async id => chat.company(id), autonomy: async (id, a) => { s.setAutonomy(id, a); return chat.company(id) }, forgetRules: async id => { s.forgetRules(id); return chat.company(id) },
    spending: async (id, set) => (set ? s.setSpending(id, set.each, set.day) : s.spending(id)), cards: async id => conductor.cards(id), answerCard: async (id, card, reply, tokens) => conductor.answer(id, card, reply, taken(tokens)), interviewFiles: async (id, q, tokens, links) => chat.interviewFiles(id, q, taken(tokens), links),
    routines: async id => conductor.routines(id), saveRoutine: async (id, r) => conductor.saveRoutine(id, r), removeRoutine: async (id, r) => conductor.removeRoutine(id, r),
    connections: async id => hub.list(id), connect: async (id, c, secret) => { if (!s.repo.session(id)) throw new UserError('Sessão não encontrada.'); void hub.connect(id, c, secret ?? undefined) }, connectCancel: async c => hub.cancel(c), useConnection: async (id, c, on) => hub.use(id, c, on), forgetConnection: async c => hub.remove(c),
    needs: async (id, run) => chat.needs(id, run), findNeeds: async id => chat.startNeeds(id),
    work: async id => s.work(id), documents: async id => s.documents(id), viewDocument: async (id, p) => viewDocument(s.projectPath(id), p),
    openDocument: async (id, p) => { const f = locate(s.projectPath(id), p); if (!canOpen(f)) throw new UserError('Este tipo de arquivo não é aberto por aqui.'); const e = await shell.openPath(f); if (e) throw new UserError('O Windows não encontrou um programa para abrir este arquivo.') },
    showDocument: async (id, p) => shell.showItemInFolder(locate(s.projectPath(id), p)),
    browser: async id => browser.state(id), browserGo: async (id, to) => { if (!s.repo.session(id)) throw new UserError('Sessão não encontrada.'); return browser.go(id, to) }, browserFrame: async (id, r) => browser.frame(id, s.repo.session(id) ? r : null),
    updateState: async () => updater.state, updateCheck: async () => updater.check(), updateDownload: async () => updater.download(), updateInstall: async () => updater.install(),
    prefs: async () => s.prefs(), setPrefs: async p => { const r = s.setPrefs(p); win?.webContents.setZoomFactor(r.uiScale); return r },
    openLogs: async () => { await shell.openPath(join(app.getPath('userData'), 'logs')) }, appInfo: async () => ({ version: app.getVersion(), recovered }),
  }
  for (const c of CHANNELS) ipcMain.handle(`atlas:${c}`, async (e, raw): Promise<IpcResult<unknown>> => {
    if (e.senderFrame?.parent || !e.senderFrame?.url.startsWith(ORIGIN + '/')) return { ok: false, error: 'Origem não autorizada.' }
    const args = schemas[c].safeParse(Array.isArray(raw) ? raw : [])
    if (!args.success) { log('warn', `IPC recusado: ${c}`, args.error.issues[0]?.message); return { ok: false, error: 'Pedido inválido.' } }
    try { return { ok: true, value: await (api[c] as (...a: any[]) => Promise<unknown>)(...args.data) } } catch (err) {
      if (err instanceof UserError) return { ok: false, error: err.message }
      log('error', `Falha em ${c}`, err)
      return { ok: false, error: String(err).includes('ATLAS_READONLY') ? 'A estrutura da empresa é somente leitura.' : 'Algo falhou no ATLAS. Os detalhes estão no log.' }
    }
  })
}

function createWindow(scale: number) {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1024, minHeight: 640, show: false, backgroundColor: '#14161a', title: 'ATLAS', icon: join(ROOT, '..', 'build', 'icon.png'),
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#00000000', symbolColor: '#c9c5bc', height: 44 },
    webPreferences: { preload: join(ROOT, 'preload', 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false, plugins: true, zoomFactor: scale },
  })
  win.once('ready-to-show', () => win?.show())
  win.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) void shell.openExternal(url); return { action: 'deny' } })
  win.webContents.on('will-navigate', e => e.preventDefault())
  win.webContents.on('render-process-gone', (_e, d) => { log('error', `Interface encerrada: ${d.reason}`); if (d.reason !== 'clean-exit') win?.reload() })
  win.webContents.on('console-message', d => { if (d.level === 'error') log('error', `Interface: ${d.message}`) })
  win.on('closed', () => { win = null })
  void win.loadURL(`${ORIGIN}/index.html`)
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus() } })
  app.whenReady().then(async () => {
    const dir = app.getPath('userData')
    initLogger(join(dir, 'logs'))
    process.on('uncaughtException', e => log('error', 'Exceção não tratada', e))
    process.on('unhandledRejection', e => log('error', 'Promessa rejeitada', e))
    Menu.setApplicationMenu(null)

    const web = join(ROOT, 'renderer')
    protocol.handle('atlas', req => {
      const url = new URL(req.url)
      // atlas://arquivo/<empresa>/<caminho>: só arquivos de mídia dentro da pasta de uma empresa aberta.
      if (url.host === 'arquivo') try { const [, id, path] = url.pathname.split('/'); return mediaResponse(locate(svc!.projectPath(id), decodeURIComponent(path)), req.headers.get('range')) } catch { return new Response(null, { status: 404 }) }
      const path = resolve(web, '.' + decodeURIComponent(url.pathname)), rel = relative(web, path)
      if (rel.startsWith('..') || isAbsolute(rel)) return new Response(null, { status: 404 })
      return net.fetch(pathToFileURL(path).toString())
    })
    session.defaultSession.setPermissionRequestHandler((_w, p, cb) => cb(p === 'clipboard-sanitized-write'))

    const { db, recovered } = openDatabase(dir)
    svc = new AtlasService(new Repository(db), { dir })
    const account = new ClaudeAccount(join(dir, 'claude'), () => (!app.isPackaged && process.env.ATLAS_CLAUDE_PATH) || findClaude())
    const browser = new Browser(() => win, !app.isPackaged && process.env.ATLAS_BROWSER_LOCAL === '1')
    const hub = new ConnectionHub(svc.repo, {
      secrets: vault(join(dir, 'conexoes')), account: () => account.connectors(), openUrl: u => { if (/^https:\/\//.test(u)) void shell.openExternal(u); else throw new UserError('O serviço devolveu um endereço de login inseguro.') },
      pickFolder: async name => { const r = await dialog.showOpenDialog(win!, { title: `${name}: escolha a pasta`, properties: ['openDirectory'] }); return r.canceled ? null : r.filePaths[0] },
    })
    const conductor = new Conductor(svc, account, hub, browser)
    const chat = new ChatService(svc, keyStore(join(dir, 'claude.key')), undefined, account, conductor)
    const updater = new Updater({ version: app.getVersion(), repo: 'Jaolimas/atlas-workforce', dir: join(dir, 'atualizacao'), canInstall: app.isPackaged, quit: () => app.quit() })
    svc.onUpdate = u => push('update', u)
    svc.onSessions = () => push('sessions', null)
    svc.onWork = (sessionId, item) => push('work', { sessionId, item })
    conductor.onCards = (sessionId, cards) => push('cards', { sessionId, cards })
    browser.onState = (sessionId, state) => push('browser', { sessionId, state })
    hub.onChange = () => push('connections', null)
    chat.onDelta = d => push('chat', d)
    chat.onProposal = (draftId, proposal) => push('proposal', { draftId, proposal })
    chat.onStatus = v => push('claude', v)
    updater.onChange = v => push('updater', v)
    registerApi(svc, chat, updater, recovered, conductor, hub, browser)
    for (const x of svc.sessions()) void svc.deliver(x.id).catch(e => log('warn', 'Envio pendente não concluído', e)) // cópia interrompida ao fechar
    await svc.start()
    createWindow(svc.prefs().uiScale)
    setTimeout(() => { try { backupDatabase(db, dir) } catch (e) { log('warn', 'Backup falhou', e) } }, 20_000)
    void chat.refreshAccount().catch(e => log('warn', 'Conta do Claude não conferida', e)).finally(() => { const t = () => void chat.tick().catch(e => log('warn', 'Rotinas não conferidas', e)); setTimeout(t, 10_000); setInterval(t, 30_000) })
    if (app.isPackaged) { void updater.check(); setInterval(() => void updater.check(), 6 * 3_600_000) }
    log('info', `ATLAS ${app.getVersion()} iniciado`)
    app.on('will-quit', () => { chat.stop(); hub.stop(); browser.stop(); svc?.stop(); try { db.close() } catch { /* já fechado */ } })
  }).catch(e => { log('error', 'Falha ao iniciar', e); dialog.showErrorBox('ATLAS', 'O ATLAS não conseguiu iniciar. Os detalhes estão no log.'); app.exit(1) })
  app.on('window-all-closed', () => app.quit())
}
