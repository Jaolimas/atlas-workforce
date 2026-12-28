import { createReadStream, statSync } from 'node:fs'
import { extname } from 'node:path'
import { Readable } from 'node:stream'
import type { DocumentView } from '../../shared/types'

const TYPES: Record<string, [DocumentView['kind'], string]> = {
  '.png': ['image', 'image/png'], '.jpg': ['image', 'image/jpeg'], '.jpeg': ['image', 'image/jpeg'], '.webp': ['image', 'image/webp'], '.gif': ['image', 'image/gif'], '.avif': ['image', 'image/avif'], '.bmp': ['image', 'image/bmp'],
  '.mp3': ['audio', 'audio/mpeg'], '.wav': ['audio', 'audio/wav'], '.m4a': ['audio', 'audio/mp4'], '.aac': ['audio', 'audio/aac'], '.ogg': ['audio', 'audio/ogg'], '.oga': ['audio', 'audio/ogg'], '.opus': ['audio', 'audio/ogg'], '.flac': ['audio', 'audio/flac'],
  '.mp4': ['video', 'video/mp4'], '.m4v': ['video', 'video/mp4'], '.mov': ['video', 'video/mp4'], '.webm': ['video', 'video/webm'], '.mkv': ['video', 'video/x-matroska'],
  '.pdf': ['pdf', 'application/pdf'],
}
export const mediaKind = (file: string) => TYPES[extname(file).toLowerCase()]?.[0] ?? null

/** Entrega um arquivo aos poucos, para tocar e avançar um vídeo grande sem carregá-lo inteiro. Só os tipos acima. */
export function mediaResponse(file: string, range: string | null): Response {
  const type = TYPES[extname(file).toLowerCase()]; if (!type) return new Response(null, { status: 404 })
  const size = statSync(file).size, headers: Record<string, string> = { 'content-type': type[1], 'accept-ranges': 'bytes', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' }
  const m = /^bytes=(\d*)-(\d*)$/.exec(range ?? ''); let start = 0, end = size - 1
  if (m && (m[1] || m[2])) {
    if (m[1]) { start = Number(m[1]); if (m[2]) end = Math.min(end, Number(m[2])) } else start = Math.max(0, size - Number(m[2]))
    if (start > end) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } })
    headers['content-range'] = `bytes ${start}-${end}/${size}`
  }
  headers['content-length'] = String(Math.max(0, end - start + 1))
  return new Response(size ? Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream : null, { status: headers['content-range'] ? 206 : 200, headers })
}
