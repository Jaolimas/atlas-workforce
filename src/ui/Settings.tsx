import { useState } from 'react'
import type { Quality } from '../../shared/types'
import { api } from '../api'
import { attempt, setPrefs, useAtlas } from '../store'
import { MODELS } from './Chat'
import { ConnectClaude, planName } from './Connect'
import { Dialog } from './kit'

export const SHORTCUTS: [string, string][] = [['1 2 3', 'Prédio, andar e visão global'], ['Page Up / Page Down', 'Trocar de andar'], ['Q E', 'Girar a câmera'], ['+ −', 'Zoom'], ['Setas', 'Mover a câmera'], ['R', 'Voltar à posição original'], ['F', 'Seguir o agente aberto'], ['Ctrl K', 'Buscar agente'], ['Ctrl J', 'Abrir o chat'], ['Ctrl 1 2 3', 'Trocar de sessão'], ['Ctrl ,', 'Configurações'], ['Esc', 'Fechar']]
const TIER = { baixa: 'Baixa', media: 'Média', alta: 'Alta' }
export function Settings() {
  const { prefs, diag, claude, version } = useAtlas(), [busy, setBusy] = useState(false)
  return <Dialog title="Configurações" wide onClose={() => useAtlas.setState({ settings: false })}><div className="settings">
    <section><h3>Imagem</h3><fieldset className="seg"><legend>Qualidade</legend>{([['auto', 'Automática'], ['baixa', 'Baixa'], ['media', 'Média'], ['alta', 'Alta']] as [Quality, string][]).map(([v, t]) => <label key={v}><input type="radio" name="q" checked={prefs.quality === v} onChange={() => void setPrefs({ quality: v })} />{t}</label>)}</fieldset>
      <label className="line">Tamanho da interface<select value={prefs.uiScale} onChange={e => void setPrefs({ uiScale: +e.target.value })}>{[0.85, 1, 1.15, 1.3, 1.5].map(v => <option key={v} value={v}>{Math.round(v * 100)}%</option>)}</select></label>
      <label className="line">Reduzir movimento da câmera e dos menus<input type="checkbox" checked={prefs.reduceMotion} onChange={e => void setPrefs({ reduceMotion: e.target.checked })} /></label>
      {diag && <dl className="table mono diag"><div><dt>Quadros por segundo</dt><dd>{diag.fps}</dd></div><div><dt>CPU por quadro</dt><dd>{diag.frameMs} ms</dd></div><div><dt>Chamadas de desenho</dt><dd>{diag.drawCalls}</dd></div><div><dt>Geometrias / texturas</dt><dd>{diag.geometries} / {diag.textures}</dd></div><div><dt>Memória da interface</dt><dd>{diag.heapMb ?? '?'} MB</dd></div><div><dt>Nível em uso</dt><dd>{TIER[diag.tier]}</dd></div></dl>}</section>
    <section><h3>Claude</h3>{claude?.configured ? <><p>{claude.source === 'account' ? `Conectado com a sua conta do Claude${claude.plan ? ` (${planName(claude.plan)})` : ''}, pelo Claude Code.` : claude.source === 'stored' ? `Conectado com a chave ${claude.hint ?? ''}, cifrada pelo Windows.` : 'Conectado com as credenciais da API deste computador.'}</p><label className="line">Modelo<select value={claude.model} onChange={e => void attempt(async () => useAtlas.setState({ claude: await api.claudeModel(e.target.value) }))}>{MODELS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label><button className="btn" disabled={busy} onClick={() => { setBusy(true); void setPrefs({ claudeLater: true }).then(() => attempt(async () => useAtlas.setState({ claude: await api.claudeDisconnect() }))).finally(() => setBusy(false)) }}>Desconectar</button>{claude.source === 'account' && <p className="quiet">Isto desliga só o ATLAS. Você continua com a sessão aberta no Claude Code.</p>}</> : <ConnectClaude compact />}
      <h3>Diagnóstico</h3><p className="quiet">Os registros ficam só neste computador e não guardam credenciais.</p><button className="btn" onClick={() => void attempt(() => api.openLogs())}>Abrir pasta de registros</button></section>
    <section className="keys"><h3>Atalhos</h3><dl>{SHORTCUTS.map(([k, t]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{t}</dd></div>)}</dl><p className="quiet">No prédio: arraste para mover, gire com o botão do meio, clique num personagem para abrir e use o botão direito para mandá-lo a outro ponto do andar.</p><p className="footnote">ATLAS {version}</p></section>
  </div></Dialog>
}
