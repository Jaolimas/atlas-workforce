import { lookup } from 'node:dns/promises'
import { BlockList, isIP } from 'node:net'

// Listas separadas: numa só, a faixa ::ffff:0:0/96 valeria também para todo endereço IPv4.
const v4 = new BlockList(), v6 = new BlockList()
for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]] as const) v4.addSubnet(a, n, 'ipv4')
// ::ffff:0:0/96 e 64:ff9b::/96 levam um endereço IPv4 dentro e não aparecem em sites comuns.
for (const [a, n] of [['::', 127], ['::ffff:0:0', 96], ['64:ff9b::', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as const) v6.addSubnet(a, n, 'ipv6')
/** Endereço deste computador, da rede local ou reservado. */
export const isPrivateAddress = (ip: string) => { const a = ip.replace(/^\[|\]$/g, '').split('%')[0], v = isIP(a); return v === 4 ? v4.check(a, 'ipv4') : v === 6 && v6.check(a, 'ipv6') }
type Resolve = (host: string) => Promise<string[]>
const system: Resolve = async h => (await lookup(h, { all: true })).map(x => x.address)
/** Um nome público pode apontar para dentro da rede: confere para onde ele leva. Sem resposta do DNS, nada abre mesmo. */
export async function reachesPrivate(host: string, resolve: Resolve = system): Promise<boolean> {
  const h = host.replace(/^\[|\]$/g, ''); if (isIP(h)) return isPrivateAddress(h)
  try { return (await resolve(h)).some(isPrivateAddress) } catch { return false }
}
