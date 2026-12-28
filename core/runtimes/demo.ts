import { rng } from '../../shared/appearance'
import type { AgentDraft, CompanyProposal } from '../../shared/types'
import type { AdapterContext, AdapterEvent, AgentRuntime } from './types'

const DEPARTMENTS: [string, string[], string[]][] = [
  ['Marketing', ['Redação', 'SEO', 'Mídia paga', 'Social', 'E-mail', 'Marca', 'Conteúdo', 'Eventos', 'Parcerias', 'Métricas'], ['Escrever a página de lançamento', 'Revisar o calendário de posts', 'Comparar campanhas do mês']],
  ['Desenvolvimento', ['Frontend', 'Backend', 'API', 'Dados', 'Mobile', 'Testes', 'Infra', 'Revisão', 'Segurança', 'Docs'], ['Corrigir a paginação do histórico', 'Escrever testes do checkout', 'Revisar o pull request']],
  ['Financeiro', ['Contas a pagar', 'Cobrança', 'Fluxo de caixa', 'Fiscal', 'Orçamento', 'Auditoria', 'Preços', 'Relatórios', 'Folha', 'Conciliação'], ['Conciliar os lançamentos', 'Projetar o caixa do trimestre', 'Conferir notas fiscais']],
  ['Operações', ['Logística', 'Estoque', 'Compras', 'Qualidade', 'Processos', 'Rotas', 'Fornecedores', 'Planejamento', 'Inventário', 'Turnos'], ['Recalcular o ponto de reposição', 'Mapear atrasos de entrega', 'Atualizar o processo de compras']],
  ['Atendimento', ['Triagem', 'Chat', 'E-mail', 'Voz', 'Retenção', 'Base de ajuda', 'Escalonamento', 'NPS', 'Reembolso', 'Onboarding'], ['Classificar chamados novos', 'Atualizar um artigo de ajuda', 'Resumir reclamações da semana']],
  ['Produto', ['Pesquisa', 'Roadmap', 'Métricas', 'Experimentos', 'Especificação', 'Feedback', 'Concorrência', 'Preços', 'Lançamento', 'Descoberta'], ['Sintetizar entrevistas', 'Escrever a especificação', 'Ler o teste A/B']],
  ['Design', ['Interface', 'Ilustração', 'Protótipo', 'Acessibilidade', 'Design system', 'Ícones', 'Motion', 'Pesquisa visual', 'Textos', 'Revisão'], ['Auditar contraste', 'Desenhar o estado vazio', 'Padronizar os ícones']],
  ['Jurídico', ['Contratos', 'Privacidade', 'Licenças', 'Compliance', 'Marcas', 'Termos', 'Trabalhista', 'Risco', 'Pareceres', 'Prazos'], ['Revisar um contrato', 'Conferir licenças de código', 'Atualizar os termos de uso']],
  ['Dados', ['Pipelines', 'Modelagem', 'Painéis', 'Qualidade', 'Previsão', 'Catálogo', 'Experimentos', 'Governança', 'Consultas', 'Alertas'], ['Validar o pipeline diário', 'Montar o painel de vendas', 'Investigar um pico']],
  ['Pessoas', ['Recrutamento', 'Onboarding', 'Treinamento', 'Clima', 'Benefícios', 'Desempenho', 'Comunicação', 'Agenda', 'Políticas', 'Cultura'], ['Triar currículos', 'Montar a trilha de treinamento', 'Resumir a pesquisa de clima']],
]
const TOOLS = ['Read', 'Edit', 'Bash', 'Grep', 'WebSearch', 'Write']
const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-')

/** Empresa de demonstração: 10 andares, 100 agentes e 10 gerentes. Nada aqui é real, e a interface diz isso. */
export function demoProposal(name = 'Empresa de demonstração'): CompanyProposal {
  const agents: AgentDraft[] = []
  const mk = (key: string, label: string, role: string, dept: string): AgentDraft => ({ key, name: label, kind: 'external', role, description: `Agente fictício do ambiente de demonstração (${dept}).`, responsibilities: [], tools: TOOLS.slice(0, 3), skills: [], model: null, sourcePath: null, memoryPath: null, memoryScope: null })
  const departments = DEPARTMENTS.map(([dept, roles]) => {
    const managerKey = `demo-${slug(dept)}-gerente`
    agents.push(mk(managerKey, `Gerente de ${dept}`, 'Gerente', dept))
    const agentKeys = roles.map(r => { const key = `demo-${slug(dept)}-${slug(r)}`; agents.push(mk(key, `${r}`, `Especialista em ${r.toLowerCase()}`, dept)); return key })
    return { name: dept, basis: 'demonstração', agentKeys, managerKey, managerBasis: 'declared' as const }
  })
  return { name, description: 'Dados fictícios para conhecer o ATLAS.', runtime: 'demo', projectPath: null, agents, departments, analyzed: [{ label: 'Origem', detail: 'gerada pelo ATLAS, sem dados reais' }], warnings: ['Este é um ambiente de demonstração: tarefas, resultados e aprovações são simulados.'] }
}

/** Gera eventos simulados pelo mesmo caminho dos eventos reais, com a origem "demo". */
export class DemoRuntime implements AgentRuntime {
  readonly kind = 'demo'
  private timers = new Set<NodeJS.Timeout>()
  constructor(private seed = 7, private speed = 1) {}

  start(ctx: AdapterContext) {
    ctx.link({ state: 'connected', detail: 'Ambiente de demonstração: eventos simulados.' })
    const r = rng(this.seed); let n = 0
    const boot = Date.now()
    const later = (ms: number, fn: () => void) => { const t = setTimeout(() => { this.timers.delete(t); fn() }, ms / this.speed); this.timers.add(t) }
    const emit = (agentKey: string, type: AdapterEvent['type'], payload: AdapterEvent['payload']) => ctx.emit('demo', [{ id: `demo:${boot}:${n++}`, timestamp: Date.now(), agentKey, type, payload: { agentLabel: agentKey, ...payload } }])
    const titles = (key: string) => DEPARTMENTS.find(d => key.startsWith(`demo-${slug(d[0])}-`))?.[2] ?? ['Tarefa simulada']
    const cycle = (key: string) => {
      const list = titles(key), title = list[Math.floor(r() * list.length)], taskId = `demo-task:${boot}:${n}`
      emit(key, 'task.running', { taskId, title })
      let steps = 2 + Math.floor(r() * 5)
      const step = () => {
        if (steps-- > 0) {
          const tool = TOOLS[Math.floor(r() * TOOLS.length)], roll = r()
          if (roll < 0.08) {
            const approvalId = `demo-ap:${boot}:${n}`
            emit(key, 'approval.pending', { approvalId, tool, title: `Permissão para usar ${tool}`, detail: 'Pedido simulado' })
            let open = true
            const go = (result: string | null) => { if (!open) return; open = false; if (result) emit(key, 'approval.resolved', { approvalId, result }); step() }
            ctx.hold(approvalId, { tool, cwd: null, fields: [{ key: 'demo', label: 'Pedido simulado', value: `${title}\nFerramenta: ${tool}` }], note: 'Demonstração: aprovar ou recusar não executa nada.', truncated: false }, () => go(null))
            later(45_000 + r() * 30_000, () => { if (open) { ctx.drop(approvalId); go('encerrada na simulação') } })
          } else if (roll < 0.25) { emit(key, 'tool.waiting', { tool, detail: 'Resposta externa simulada' }); later(6000 + r() * 12_000, step) }
          else { emit(key, 'tool.started', { tool }); later(4000 + r() * 9000, () => { emit(key, 'tool.completed', { tool }); step() }) }
        } else {
          const failed = r() < 0.06
          emit(key, failed ? 'task.failed' : 'task.completed', failed ? { taskId, detail: 'Falha simulada' } : { taskId, result: 'Resultado simulado' })
          later((failed ? 14_000 : 25_000) + r() * 70_000, () => cycle(key))
        }
      }
      later(3000 + r() * 4000, step)
    }
    for (const key of ctx.agentKeys) later(r() * 60_000, () => cycle(key))
  }
  stop() { for (const t of this.timers) clearTimeout(t); this.timers.clear() }
}

/** Runtimes de terceiros publicam por HTTP local (docs/EVENTOS.md); não há nada para consultar daqui. */
export class GenericRuntime implements AgentRuntime {
  readonly kind = 'generic'
  start(ctx: AdapterContext) { ctx.link({ state: 'connected', detail: 'Aguardando eventos do runtime externo.' }) }
  stop() {}
}
