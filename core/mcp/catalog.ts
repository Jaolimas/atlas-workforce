import type { ConnectorRoute } from '../../shared/types'

export interface Connector { id: string; name: string; group: string; about: string; route: ConnectorRoute; /** Servidor MCP oficial do serviço. */ url?: string; /** Nome do conector na conta do Claude. */ claude?: string; link?: string; field?: { label: string; placeholder: string }; steps: string[]; note?: string }

const LOGIN = (n: string) => ['Clique em Conectar. O navegador abre na página do serviço.', `Entre na sua conta do ${n} e clique em permitir.`, 'Volte ao ATLAS. A conexão aparece como pronta sozinha.']
const CLAUDE = (n: string) => ['Clique em Conectar. Se a sua conta do Claude já tiver este conector, ele fica pronto na hora.', `Se não tiver, o navegador abre os conectores do Claude: procure ${n}, clique em conectar e permita o acesso.`, 'Volte ao ATLAS. Ele confere sozinho por alguns minutos.']
const COMPOSIO = (n: string) => ['Clique em Conectar e entre no Composio, um serviço gratuito para uso pessoal que faz a ponte com outros aplicativos.', `Na conversa, peça para conectar o ${n}. O agente traz um link do Composio: abra, entre na sua conta e permita.`]

/** Só entram aqui caminhos oficiais. O que não tem um é dito com clareza em `note`. */
export const CATALOG: Connector[] = [
  { id: 'gmail', name: 'Gmail', group: 'Google', about: 'Ler, procurar e preparar e-mails.', route: 'claude', claude: 'Gmail', steps: CLAUDE('Gmail') },
  { id: 'drive', name: 'Google Drive', group: 'Google', about: 'Encontrar e ler arquivos do Drive.', route: 'claude', claude: 'Google Drive', steps: CLAUDE('Google Drive') },
  { id: 'agenda', name: 'Google Agenda', group: 'Google', about: 'Ver compromissos e marcar horários.', route: 'claude', claude: 'Google Calendar', steps: CLAUDE('Google Calendar') },
  { id: 'notion', name: 'Notion', group: 'Notas e arquivos', about: 'Ler e organizar páginas e bancos de dados.', route: 'login', url: 'https://mcp.notion.com/mcp', steps: LOGIN('Notion') },
  { id: 'obsidian', name: 'Obsidian', group: 'Notas e arquivos', about: 'Ler as notas do seu cofre.', route: 'folder', steps: ['Clique em Escolher pasta.', 'Selecione a pasta do seu cofre do Obsidian.'], note: 'O cofre é uma pasta de textos, então não há conta para conectar. Gravar nele sempre pede sua aprovação.' },
  { id: 'arquivos', name: 'Pasta do computador', group: 'Notas e arquivos', about: 'Ler os arquivos de uma pasta sua.', route: 'folder', steps: ['Clique em Escolher pasta.', 'Selecione só a pasta que os agentes podem ler.'], note: 'A pasta da própria empresa já está liberada. Gravar em outra pasta sempre pede sua aprovação.' },
  { id: 'slack', name: 'Slack', group: 'Mensagens', about: 'Ler canais e preparar mensagens.', route: 'claude', claude: 'Slack', steps: CLAUDE('Slack') },
  { id: 'whatsapp', name: 'WhatsApp Business', group: 'Mensagens', about: 'Enviar mensagens pela conta comercial oficial.', route: 'composio', steps: COMPOSIO('WhatsApp'), note: 'Só funciona com a API do WhatsApp Business. O WhatsApp pessoal não tem um caminho oficial, e usar um não oficial pode bloquear seu número.' },
  { id: 'clickup', name: 'ClickUp', group: 'Tarefas', about: 'Criar e acompanhar tarefas.', route: 'login', url: 'https://mcp.clickup.com/mcp', steps: LOGIN('ClickUp') },
  { id: 'trello', name: 'Trello', group: 'Tarefas', about: 'Criar e mover cartões.', route: 'composio', steps: COMPOSIO('Trello') },
  { id: 'navegador', name: 'Navegador do ATLAS', group: 'Web', about: 'Abrir sites, ler páginas e preencher formulários à sua vista.', route: 'builtin', steps: [], note: 'Faz o papel do Playwright e do Chrome DevTools. Já vem ligado e você acompanha tudo em Trabalho.' },
  { id: 'tavily', name: 'Tavily', group: 'Web', about: 'Pesquisa na web feita para agentes.', route: 'login', url: 'https://mcp.tavily.com/mcp/', steps: LOGIN('Tavily') },
  { id: 'firecrawl', name: 'Firecrawl', group: 'Web', about: 'Extrair o conteúdo de sites inteiros.', route: 'login', url: 'https://mcp.firecrawl.dev/v2/mcp-oauth', steps: LOGIN('Firecrawl') },
  { id: 'github', name: 'GitHub', group: 'Desenvolvimento', about: 'Repositórios, issues e pull requests.', route: 'key', url: 'https://api.githubcopilot.com/mcp/', link: 'https://github.com/settings/personal-access-tokens/new', field: { label: 'Token do GitHub', placeholder: 'github_pat_…' }, steps: ['Abra a página do GitHub e crie um token só com os repositórios que os agentes podem ver.', 'Copie o token e cole aqui. Ele fica cifrado neste computador.'] },
  { id: 'supabase', name: 'Supabase', group: 'Desenvolvimento', about: 'Projetos, tabelas e registros.', route: 'login', url: 'https://mcp.supabase.com/mcp', steps: LOGIN('Supabase') },
  { id: 'postgres', name: 'PostgreSQL', group: 'Desenvolvimento', about: 'Consultar um banco, sem alterar nada.', route: 'key', field: { label: 'Endereço de conexão', placeholder: 'postgresql://usuario:senha@servidor:5432/banco' }, steps: ['Copie o endereço de conexão do seu banco. Prefira um usuário que só possa ler.', 'Cole aqui. Ele fica cifrado neste computador.'] },
  { id: 'context7', name: 'Context7', group: 'Desenvolvimento', about: 'Documentação atualizada de bibliotecas.', route: 'login', url: 'https://mcp.context7.com/mcp', steps: ['Clique em Conectar. Não precisa de conta.'] },
  { id: 'figma', name: 'Figma', group: 'Design', about: 'Ler arquivos e componentes de design.', route: 'claude', claude: 'Figma', steps: CLAUDE('Figma'), note: 'O Figma só aceita aplicativos aprovados por ele, por isso a conexão passa pela sua conta do Claude.' },
  { id: 'composio', name: 'Composio', group: 'Outros aplicativos', about: 'Ponte para centenas de aplicativos com um login só.', route: 'login', url: 'https://connect.composio.dev/mcp', steps: LOGIN('Composio'), note: 'As autorizações dos aplicativos conectados por ele ficam guardadas no Composio, não no ATLAS. O plano gratuito tem limite mensal de uso.' },
]
export const connector = (id: string) => CATALOG.find(c => c.id === id)
/** Conector que de fato carrega as ferramentas: Trello e WhatsApp chegam pelo Composio. */
export const carrier = (c: Connector) => (c.route === 'composio' ? connector('composio')! : c)
