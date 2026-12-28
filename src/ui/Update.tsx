import { Download, RefreshCw, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { api } from '../api'
import { attempt, toast, useAtlas } from '../store'
import { Dialog } from './kit'

/** Canto inferior esquerdo: busca, baixa e instala uma versão nova. Nada é baixado ou instalado sem o clique. */
export function UpdateButton({ floating }: { floating?: boolean }) {
  const u = useAtlas(s => s.updater), version = useAtlas(s => s.version), [ask, setAsk] = useState(false)
  const hot = u.state === 'available' || u.state === 'ready', busy = u.state === 'checking' || u.state === 'downloading'
  const label = u.state === 'checking' ? 'Buscando versão nova' : u.state === 'available' ? `Baixar versão ${u.version}` : u.state === 'downloading' ? `Baixando ${u.percent ?? 0}%` : u.state === 'ready' ? 'Reiniciar e atualizar' : 'Buscar atualização'
  const go = () => {
    if (u.state === 'ready') return setAsk(true)
    void attempt(async () => {
      const r = await (u.state === 'available' ? api.updateDownload() : api.updateCheck())
      if (r.state === 'current') toast(`Você já está na versão mais recente, a ${version}.`, 'info')
      if (r.state === 'error' && r.message) toast(r.message)
    })
  }
  return <><button className={`update ${hot ? 'hot' : ''} ${floating ? 'floating' : ''}`} disabled={busy} onClick={go} title={`Versão instalada: ${version}`}>{u.state === 'ready' ? <RotateCcw /> : hot || u.state === 'downloading' ? <Download /> : <RefreshCw className={busy ? 'turning' : ''} />}<span>{label}</span></button>
    {ask && <Dialog title={`Atualizar para a versão ${u.version}?`} onClose={() => setAsk(false)}><p>O ATLAS vai fechar, instalar a atualização e abrir de novo. Suas empresas continuam como estão. Pedidos de aprovação abertos voltam para a janela do Claude Code.</p><footer><button className="btn" onClick={() => setAsk(false)}>Depois</button><button className="btn primary" onClick={() => { setAsk(false); void attempt(() => api.updateInstall()) }}>Atualizar agora</button></footer></Dialog>}</>
}
