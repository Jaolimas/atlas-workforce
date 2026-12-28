import { app, BrowserWindow, dialog, ipcMain, Menu, protocol, net, safeStorage, session, shell } from 'electron'
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, join, relative, resolve, isAbsolute } from 'node:path'
import { pathToFileURL } from 'node:url'
import { ChatService, type KeyStore } from '../core/chat/chat'
import { ClaudeAccount, findClaude } from '../core/claude/account'
import { backupDatabase, openDatabase } from '../core/db'
import { initLogger, log } from '../core/logger'
import { Repository } from '../core/repository'
import { listClaudeSessions } from '../core/runtimes/claudeRuntime'
import { schemas } from '../core/schemas'
import { AtlasService, UserError } from '../core/service'
import { Updater } from '../core/updater'
import { CHANNELS, type AtlasApi, type AtlasEvents, type IpcResult } from '../shared/ipc'

const ROOT = join(import.meta.dirname, '..')
const ORIGIN = 'atlas://app'
if (process.env.ATLAS_DATA_DIR) app.setPath('userData', resolve(process.env.ATLAS_DATA_DIR))
app.setName('ATLAS')
app.setAppUserModelId('dev.atlas.workforce')
protocol.registerSchemesAsPrivileged([{ scheme: 'atlas', privileges: { standard: true, secure: true, supportFetchAPI: true } }])

let win: BrowserWindow | null = null
let svc: AtlasService | null = null

/** Chave cifrada pelo cofre do sistema (DPAPI no Windows). Nunca vai para o banco, o log ou a interface. */
function keyStore(dir: string): KeyStore {
  const file = join(dir, 'claude.key')
  return {
    get: async () => { if (!existsSync(file)) return null; try { return (await safeStorage.decryptStringAsync(readFileSync(file))).result } catch (e) { log('warn', 'Chave ilegível neste usuário do Windows', e); return null } },
    set: async key => { if (!(await safeStorage.isAsyncEncryptionAvailable())) throw new UserError('O cofre de credenciais do sistema não está disponível.'); writeFileSync(file, await safeStorage.encryptStringAsync(key), { mode: 0o600 }) },
    clear: async () => rmSync(file, { force: true }),
  }
}

const push = <K extends keyof AtlasEvents>(name: K, v: AtlasEvents[K]) => { if (win && !win.isDestroyed()) win.webContents.send(`atlas:on:${name}`, v) }

function registerApi(s: AtlasService, chat: ChatService, updater: Updater, recovered: string | null) {
  const files = new Map<string, { name: string; text: string }>()
  const api: AtlasApi = {
    sessions: async () => s.sessions(), createDraft: async () => s.createDraft(), snapshot: async id => s.snapshot(id),
    removeSession: async id => { chat.cancel(id, 'consult'); chat.cancel(id, 'design'); chat.interviewCancel(id); s.removeSession(id) },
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
      return s.commit(id, input, folder)
    },
    claudeSessions: async () => (await listClaudeSessions()).filter(x => x.projectPath && existsSync(x.projectPath)),
    setHooks: async (id, on) => s.setHooks(id, on), endpoint: async id => s.endpoint(id),
    claudeStatus: async () => chat.status(), claudeAccount: async () => chat.accountInfo(), claudeLogin: async () => { const r = await chat.login(u => push('loginUrl', u)); win?.focus(); return r }, claudeLoginCancel: async () => chat.cancelLogin(), claudeConnect: async k => chat.connect(k), claudeDisconnect: async () => chat.disconnect(), claudeModel: async m => { chat.setModel(m as never); return chat.status() },
    chatHistory: async (id, c) => chat.history(id, c), chatCancel: async (id, c) => chat.cancel(id, c), chatClear: async (id, c) => chat.clear(id, c),
    chatSend: async (id, c, text, tokens) => {
      const attached = tokens.map(t => files.get(t)).filter(f => !!f)
      if (!text.trim() && !attached.length) throw new UserError('Escreva uma mensagem.')
      const m = await chat.send(id, c, text.trim(), attached)
      tokens.forEach(t => files.delete(t))
      return m
    },
    pickTextFiles: async () => {
      const r = await dialog.showOpenDialog(win!, { title: 'Anexar arquivos de texto', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Texto', extensions: ['txt', 'md', 'json', 'csv', 'yaml', 'yml', 'html'] }] })
      if (r.canceled) return []
      return r.filePaths.slice(0, 10).map(p => {
        const size = statSync(p).size
        if (size > 1_000_000) throw new UserError(`"${basename(p)}" passa de 1 MB. Anexe um trecho menor.`)
        const token = randomUUID(); files.set(token, { name: basename(p), text: readFileSync(p, 'utf8') })
        return { token, name: basename(p), size }
      })
    },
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
    webPreferences: { preload: join(ROOT, 'preload', 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false, zoomFactor: scale },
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
      const path = resolve(web, '.' + decodeURIComponent(new URL(req.url).pathname)), rel = relative(web, path)
      if (rel.startsWith('..') || isAbsolute(rel)) return new Response(null, { status: 404 })
      return net.fetch(pathToFileURL(path).toString())
    })
    session.defaultSession.setPermissionRequestHandler((_w, p, cb) => cb(p === 'clipboard-sanitized-write'))

    const { db, recovered } = openDatabase(dir)
    svc = new AtlasService(new Repository(db))
    const chat = new ChatService(svc, keyStore(dir), undefined, new ClaudeAccount(join(dir, 'claude'), () => (!app.isPackaged && process.env.ATLAS_CLAUDE_PATH) || findClaude()))
    const updater = new Updater({ version: app.getVersion(), repo: 'Jaolimas/atlas-workforce', dir: join(dir, 'atualizacao'), canInstall: app.isPackaged, quit: () => app.quit() })
    svc.onUpdate = u => push('update', u)
    svc.onSessions = () => push('sessions', null)
    chat.onDelta = d => push('chat', d)
    chat.onProposal = (draftId, proposal) => push('proposal', { draftId, proposal })
    chat.onStatus = v => push('claude', v)
    updater.onChange = v => push('updater', v)
    registerApi(svc, chat, updater, recovered)
    await svc.start()
    createWindow(svc.prefs().uiScale)
    setTimeout(() => { try { backupDatabase(db, dir) } catch (e) { log('warn', 'Backup falhou', e) } }, 20_000)
    void chat.refreshAccount().catch(e => log('warn', 'Conta do Claude não conferida', e))
    if (app.isPackaged) { void updater.check(); setInterval(() => void updater.check(), 6 * 3_600_000) }
    log('info', `ATLAS ${app.getVersion()} iniciado`)
    app.on('will-quit', () => { chat.stop(); svc?.stop(); try { db.close() } catch { /* já fechado */ } })
  }).catch(e => { log('error', 'Falha ao iniciar', e); dialog.showErrorBox('ATLAS', 'O ATLAS não conseguiu iniciar. Os detalhes estão no log.'); app.exit(1) })
  app.on('window-all-closed', () => app.quit())
}
