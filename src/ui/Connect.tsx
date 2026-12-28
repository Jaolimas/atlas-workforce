import { useCallback, useEffect, useRef, useState } from 'react'
import type { ClaudeAccountInfo } from '../../shared/types'
import { api, message } from '../api'
import { setPrefs, useAtlas } from '../store'
import { Spark } from './Chat'
import { UpdateButton } from './Update'

export const planName = (p: string | null) => (p ? `plano ${p.charAt(0).toUpperCase()}${p.slice(1)}` : 'sua conta')

/** Entrar com a conta do Claude. O login é o oficial do Claude Code; o ATLAS só recebe "entrou" ou "não entrou". */
export function ConnectClaude({ compact }: { compact?: boolean }) {
  const [info, setInfo] = useState<ClaudeAccountInfo | null>(null), [busy, setBusy] = useState<'login' | 'key' | null>(null), [url, setUrl] = useState<string | null>(null), [error, setError] = useState<string | null>(null), [key, setKey] = useState('')
  const cancelled = useRef(false), signing = useRef(false)
  const look = useCallback(() => { setInfo(null); api.claudeAccount().then(setInfo, e => { setInfo({ installed: false, loggedIn: false, plan: null }); setError(message(e)) }) }, [])
  useEffect(() => { look(); const off = api.on('loginUrl', setUrl); return () => { off(); if (signing.current) void api.claudeLoginCancel() } }, [look])
  const login = async () => {
    setBusy('login'); setError(null); setUrl(null); cancelled.current = false; signing.current = true
    try { const claude = await api.claudeLogin(); signing.current = false; useAtlas.setState({ claude }) } catch (e) { signing.current = false; if (!cancelled.current) setError(message(e)); setBusy(null) }
  }
  const useKey = async (k: string | null) => { setBusy('key'); setError(null); try { useAtlas.setState({ claude: await api.claudeConnect(k) }) } catch (e) { setError(message(e)); setBusy(null) } }
  return <div className="connect">
    {!compact && <><Spark /><h3>Conecte sua conta do Claude</h3><p>Com ela, o ATLAS monta sua empresa de agentes, escolhe o modelo de cada um e responde sobre o trabalho deles.</p></>}
    {busy === 'login' ? <><p role="status" className="waiting"><span className="spin" />Conclua o login na página do Claude que abriu no navegador.</p><div className="pair">{url && <a className="btn" href={url} target="_blank" rel="noreferrer">Abrir a página de novo</a>}<button className="btn" onClick={() => { cancelled.current = true; void api.claudeLoginCancel() }}>Cancelar</button></div></>
      : !info ? <p role="status" className="waiting"><span className="spin" />Procurando o Claude Code</p>
      : !info.installed ? <><p>O login usa o Claude Code, o programa oficial da Anthropic. Ele não foi encontrado neste computador.</p><div className="pair"><a className="btn primary" href="https://code.claude.com/docs/en/setup" target="_blank" rel="noreferrer">Instalar o Claude Code</a><button className="btn" onClick={look}>Verificar de novo</button></div></>
      : <button className="btn primary" disabled={!!busy} onClick={() => void login()}>{info.loggedIn ? `Usar minha conta (${planName(info.plan)})` : 'Entrar com minha conta do Claude'}</button>}
    {error && <p className="err" role="alert">{error}</p>}
    {info?.installed && busy !== 'login' && <small>O login acontece na página da Anthropic e fica guardado no Claude Code. O ATLAS não vê sua senha. O uso conta no limite do seu plano.</small>}
    <details><summary>Usar uma chave da API</summary><form onSubmit={e => { e.preventDefault(); void useKey(key.trim()) }}>
      <label>Chave da API<input type="password" value={key} onChange={e => setKey(e.target.value)} placeholder="sk-ant-…" autoComplete="off" spellCheck={false} aria-invalid={!!error} /></label>
      <button className="btn" disabled={!!busy || key.trim().length < 20}>{busy === 'key' ? 'Verificando…' : 'Conectar'}</button>
      <button type="button" className="link" disabled={!!busy} onClick={() => void useKey(null)}>Usar as credenciais da API deste computador</button>
      <small>A chave é cifrada pelo Windows e só é enviada à Anthropic. Crie uma em <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noreferrer">platform.claude.com</a>. O uso é cobrado pela API, separado do seu plano. O Opus 5.6 exige retenção de dados por 30 dias.</small></form></details>
  </div>
}

/** Primeira tela de quem acabou de instalar. */
export function FirstRun() {
  return <main className="first"><div className="glass"><ConnectClaude /><button className="link later" onClick={() => void setPrefs({ claudeLater: true })}>Agora não</button></div><UpdateButton floating /></main>
}
