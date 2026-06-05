import { Filesystem, Directory } from '@capacitor/filesystem'
import { Capacitor } from '@capacitor/core'
import { downloadDatabase } from './downloadDatabase'
import { supabase } from '../supabaseClient'


// Storage directory: use Data (internal) to avoid scoped storage permission issues on Android 11+
const STORAGE_DIR = Directory.Data
const BASE_PATH = 'downloads'

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

function sanitizeFileName(name) {
  return name.replace(/[<>:"/\\|?*]/g, '_').slice(0, 200)
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms))
}

function resolveUrl(base, relative) {
  if (!relative) return null
  if (relative.startsWith('http://') || relative.startsWith('https://')) return relative

  try {
    // Check if base is a proxied URL under /p/ prefix
    const proxyMatch = base.match(/^(https?:\/\/[^\/]+)\/p\/([A-Za-z0-9_\-]+|=*)/)
    if (proxyMatch) {
      const proxyOrigin = proxyMatch[1]
      const b64Part = proxyMatch[2]
      
      let standardB64 = b64Part.replace(/-/g, '+').replace(/_/g, '/')
      while (standardB64.length % 4) {
        standardB64 += '='
      }
      
      try {
        const decodedUrl = atob(standardB64)
        const resolvedOriginal = new URL(relative, decodedUrl).href
        const newB64 = btoa(resolvedOriginal)
          .replace(/\+/g, '-')
          .replace(/\//g, '_')
          .replace(/=/g, '')
        return `${proxyOrigin}/p/${newB64}`
      } catch (err) {
        console.error('[HLS-DL] proxy resolve failed, falling back', err)
      }
    }
    return new URL(relative, base).href
  } catch (e) {
    console.error('[HLS-DL] resolveUrl failed', base, relative, e)
    return relative
  }
}

function debug(...args) {
  console.log('[HLS-DL]', ...args)
}

function parseMasterPlaylist(text, baseUrl) {
  const lines = text.split('\n')
  const variants = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim()
    if (!line) continue
    if (line.startsWith('#EXT-X-STREAM-INF:')) {
      const bwMatch = line.match(/BANDWIDTH=(\d+)/)
      const resMatch = line.match(/RESOLUTION=(\d+x\d+)/)
      let url = null
      for (let j = i + 1; j < lines.length; j++) {
        const nextLine = lines[j].trim()
        if (!nextLine) continue
        if (nextLine.startsWith('#')) continue
        url = resolveUrl(baseUrl, nextLine)
        i = j
        break
      }
      if (url) {
        variants.push({
          bandwidth: bwMatch ? parseInt(bwMatch[1]) : 0,
          resolution: resMatch ? resMatch[1] : 'unknown',
          url
        })
      }
    }
  }
  return variants
}

function parseHls(playlistText, baseUrl) {
  const lines = playlistText.split('\n')
  const segments = []
  const keys = []
  const initSegments = []
  let version = 3
  let targetDuration = 10
  let currentKey = null
  let segmentIdx = 0
  let discontinuity = false

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim()
    if (!line || line.startsWith('#EXT-X-STREAM-INF')) continue

    if (line.startsWith('#')) {
      if (line.startsWith('#EXT-X-VERSION:')) {
        version = parseInt(line.split(':')[1]) || 3
      }
      if (line.startsWith('#EXT-X-TARGETDURATION:')) {
        targetDuration = parseFloat(line.split(':')[1]) || 10
      }
      if (line.startsWith('#EXT-X-DISCONTINUITY')) {
        discontinuity = true
      }
      if (line.startsWith('#EXT-X-KEY:')) {
        const method = line.match(/METHOD=([^,\s]+)/)?.[1]
        const uri = line.match(/URI=["']?([^"'\s,]+)["']?/)?.[1]
        const iv = line.match(/IV=(0x[0-9A-Fa-f]+)/)?.[1]

        currentKey = {
          method,
          uri: uri ? resolveUrl(baseUrl, uri) : null,
          iv: iv || null,
          startIdx: segmentIdx,
          raw: line,
        }
        keys.push(currentKey)
      }
      if (line.startsWith('#EXT-X-MAP:')) {
        const uri = line.match(/URI=["']?([^"'\s,]+)["']?/)?.[1]
        if (uri) initSegments.push({ uri: resolveUrl(baseUrl, uri) })
      }
      if (line.startsWith('#EXTINF:')) {
        const duration = parseFloat(line.match(/#EXTINF:([\d.]+)/)?.[1] || targetDuration)
        let foundSegment = false
        for (let j = i + 1; j < lines.length; j++) {
          const nxt = lines[j].trim()
          if (!nxt) continue
          if (nxt.startsWith('#')) {
            if (nxt.startsWith('#EXT-X-DISCONTINUITY')) {
              discontinuity = true
            }
            if (nxt.startsWith('#EXTINF:')) break
            continue
          }
          segments.push({
            url: resolveUrl(baseUrl, nxt),
            duration,
            index: segmentIdx++,
            key: currentKey,
            discontinuity,
          })
          discontinuity = false
          i = j
          foundSegment = true
          break
        }
        if (!foundSegment) {
          debug(`WARNING: EXTINF at line ${i + 1} has no following segment URL`)
        }
      }
    }
  }

  return { segments, keys, initSegments, version, targetDuration }
}

const isElectron = typeof window !== 'undefined' && window.require && window.process && window.process.type === 'renderer';

async function fetchElectronWithRetry(url, attempt = 1) {
  const https = window.require('https');
  const http = window.require('http');
  const { URL } = window.require('url');
  
  try {
    debug(`Electron Fetch${attempt > 1 ? ` (attempt ${attempt})` : ''}: ${url.substring(0, 100)}`);
    return await new Promise((resolve, reject) => {
      const parsedUrl = new URL(url);
      const client = parsedUrl.protocol === 'https:' ? https : http;
      
      const options = {
        headers: {
          'Referer': 'https://apiplayer.ru/',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
        },
        timeout: 12000
      };
      
      const req = client.get(url, options, (res) => {
        if (res.statusCode === 301 || res.statusCode === 302) {
          try {
            const redirectUrl = new URL(res.headers.location || '', url).href;
            resolve(fetchElectronWithRetry(redirectUrl, attempt));
          } catch (urlErr) {
            reject(new Error(`Invalid redirect URL: ${res.headers.location}`));
          }
          return;
        }
        
        if (res.statusCode === 429) {
          reject(new Error('HTTP 429'));
          return;
        }
        
        if (res.statusCode !== 200) {
          reject(new Error(`HTTP ${res.statusCode}`));
          return;
        }
        
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const buffer = Buffer.concat(chunks);
          if (buffer.byteLength === 0) {
            reject(new Error('Empty response'));
          } else {
            // Safe copy of buffer into a fresh ArrayBuffer
            const ab = new ArrayBuffer(buffer.length);
            const view = new Uint8Array(ab);
            for (let i = 0; i < buffer.length; ++i) {
              view[i] = buffer[i];
            }
            resolve(ab);
          }
        });
      });
      
      req.on('error', reject);
      req.on('timeout', () => {
        req.destroy();
        reject(new Error('Fetch timeout'));
      });
    });
  } catch (e) {
    if (attempt >= 5) {
      debug(`Electron Failed after 5 attempts: ${url.substring(0, 100)}`);
      throw e;
    }
    const is429 = e.message && e.message.includes('429');
    const delay = is429 ? attempt * 3000 : attempt * 1000;
    debug(`Electron Retry ${attempt}/5 in ${delay}ms...`);
    await sleep(delay);
    return fetchElectronWithRetry(url, attempt + 1);
  }
}

async function fetchWithRetry(url, attempt = 1) {
  if (isElectron) {
    return fetchElectronWithRetry(url, attempt);
  }

  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), 12000) // 12-second timeout per segment request
  try {
    debug(`Fetch${attempt > 1 ? ` (attempt ${attempt})` : ''}: ${url.substring(0, 100)}`)
    const res = await fetch(url, {
      headers: { Referer: 'https://apiplayer.ru/' },
      signal: controller.signal
    })
    clearTimeout(timeoutId)
    if (res.status === 429) {
      throw new Error('HTTP 429')
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const buffer = await res.arrayBuffer()
    if (buffer.byteLength === 0) throw new Error('Empty response')
    return buffer
  } catch (e) {
    clearTimeout(timeoutId)
    if (attempt >= 5) {
      debug(`Failed after 5 attempts: ${url.substring(0, 100)}`)
      throw new Error(e.message || 'Fetch timeout')
    }
    const is429 = e.message && e.message.includes('429')
    const delay = is429 ? attempt * 3000 : attempt * 1000
    debug(`Retry ${attempt}/5 in ${delay}ms${is429 ? ' (due to HTTP 429 rate limit)' : ''}...`)
    await sleep(delay)
    return fetchWithRetry(url, attempt + 1)
  }
}

async function checkUrlStatus(url) {
  try {
    const controller = new AbortController()
    const id = setTimeout(() => controller.abort(), 2000) // Lower to 2-second timeout to avoid blocking
    const res = await fetch(url, {
      method: 'GET',
      headers: { Referer: 'https://apiplayer.ru/', Range: 'bytes=0-0' },
      signal: controller.signal
    })
    clearTimeout(id)
    return res.status
  } catch (e) {
    debug('checkUrlStatus failed:', e)
    return null
  }
}

async function resolveRedirectUrl(url) {
  try {
    const controller = new AbortController()
    const id = setTimeout(() => controller.abort(), 4000)
    const res = await fetch(url, {
      method: 'GET',
      headers: { Referer: 'https://apiplayer.ru/', Range: 'bytes=0-0' },
      signal: controller.signal
    })
    clearTimeout(id)
    return res.url || url
  } catch (e) {
    debug('resolveRedirectUrl failed, falling back to original URL:', e)
    return url
  }
}

async function downloadSegment(destPath, segUrl, isNative) {
  if (isNative) {
    const resolvedUrl = await resolveRedirectUrl(segUrl)
    await Filesystem.downloadFile({
      url: resolvedUrl,
      path: destPath,
      directory: STORAGE_DIR,
      headers: { Referer: 'https://apiplayer.ru/' },
      httpHeaders: { Referer: 'https://apiplayer.ru/' }
    })
    const stats = await Filesystem.stat({ path: destPath, directory: STORAGE_DIR }).catch(() => null)
    if (!stats || !stats.size || stats.size === 0) {
      throw new Error('Downloaded file is empty or missing')
    }
    return stats.size || 0
  } else {
    const buf = await fetchWithRetry(segUrl)
    if (buf.byteLength === 0) throw new Error('Downloaded segment is empty')
    const b64 = await blobToBase64(new Blob([buf], { type: 'video/mp2t' }))
    await Filesystem.writeFile({
      path: destPath,
      data: b64.split(',')[1],
      directory: STORAGE_DIR,
    })
    return buf.byteLength
  }
}

async function downloadSegmentWithRetry(destPath, segUrl, isNative, maxRetries = 5, onRateLimit = null) {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await downloadSegment(destPath, segUrl, isNative)
    } catch (e) {
      let is429 = e.message && e.message.includes('429')
      if (!is429) {
        // Double check HTTP status directly since Filesystem.downloadFile doesn't expose it
        const status = await checkUrlStatus(segUrl)
        if (status === 429) {
          is429 = true
        }
      }
      if (is429 && onRateLimit) {
        onRateLimit()
      }
      debug(`Segment download attempt ${attempt}/${maxRetries} failed: ${e.message}${is429 ? ' (429 Rate Limited)' : ''}`)
      if (attempt === maxRetries) throw e
      const delay = is429 ? attempt * 4000 : attempt * 1500
      await sleep(delay)
    }
  }
  throw new Error('Download failed after retries')
}

export async function fetchVariants(tmdbId, type, season, episode) {
  const { data, error } = await supabase.functions.invoke('stream-download', {
    body: { tmdb_id: tmdbId, type, season, episode }
  })
  if (error || !data || data.error) {
    throw new Error(error?.message || data?.error || 'Failed to resolve stream URL')
  }
  return data
}

export async function downloadFromStream(tmdbId, type, displayName, season, episode, onProgress, variantUrl, metadataRecord = {}) {
  onProgress(0, variantUrl ? 'Starting download...' : 'Resolving stream...')

  let url = variantUrl
  if (!url) {
    const data = await fetchVariants(tmdbId, type, season, episode)
    url = data.bestUrl
  }

  onProgress(1, 'Fetching playlist...')
  debug('Resolved URL:', url)

  let playlistRes = await fetch(url, {
    headers: { Referer: 'https://apiplayer.ru/' },
  })
  if (!playlistRes.ok) throw new Error(`Playlist HTTP ${playlistRes.status}`)
  let playlistText = await playlistRes.text()

  if (playlistText.includes('#EXT-X-STREAM-INF')) {
    debug('Playlist is a Master Playlist. Selecting best variant...')
    const variants = parseMasterPlaylist(playlistText, url)
    if (variants.length === 0) throw new Error('No quality variants found in master playlist')
    variants.sort((a, b) => b.bandwidth - a.bandwidth)
    const selected = variants[0]
    url = selected.url
    debug(`Selected variant URL (${selected.resolution}, bandwidth ${selected.bandwidth}):`, url)

    playlistRes = await fetch(url, {
      headers: { Referer: 'https://apiplayer.ru/' },
    })
    if (!playlistRes.ok) throw new Error(`Variant Playlist HTTP ${playlistRes.status}`)
    playlistText = await playlistRes.text()
  }

  debug('Variant playlist preview (first 600 chars):')
  debug(playlistText.substring(0, 600))

  const playlist = parseHls(playlistText, url)
  debug(`Parsed: ${playlist.segments.length} segs, ${playlist.keys.length} keys, ${playlist.initSegments.length} init segs, v${playlist.version}`)

  if (playlist.segments.length === 0) throw new Error('No segments found in playlist')

  if (playlist.keys.length > 0) {
    debug('Encryption keys identified:', JSON.stringify(playlist.keys.map(k => ({ method: k.method, iv: k.iv, startIdx: k.startIdx, uri: k.uri }))))
  }

  const baseName = sanitizeFileName(displayName)
  const segDir = `${BASE_PATH}/${baseName}`
  const total = playlist.segments.length

  onProgress(0, `0/${total} segments`)
  await Filesystem.mkdir({ path: segDir, directory: STORAGE_DIR, recursive: true }).catch(() => {})

  const isNative = Capacitor.isNativePlatform()
  
  // Download subtitles if provided (multiple sources)
  let localSubtitlePaths = []
  if (metadataRecord.subtitles && metadataRecord.subtitles.length > 0) {
    for (let i = 0; i < metadataRecord.subtitles.length; i++) {
      const sub = metadataRecord.subtitles[i]
      try {
        debug(`Downloading subtitle ${i}: ${sub.label} from ${sub.url}`)
        const fileName = `sub_${i}.vtt`
        await downloadSegmentWithRetry(`${segDir}/${fileName}`, sub.url, isNative)
        localSubtitlePaths.push({ path: `${segDir}/${fileName}`, label: sub.label })
        debug(`Subtitle ${i} saved to: ${segDir}/${fileName}`)
      } catch (e) {
        debug(`Failed to download subtitle ${i}:`, e)
      }
    }
  }

  const initialMetadata = {
    id: metadataRecord.id || `${tmdbId}_${season ? `S${season}E${episode}` : 'movie'}`,
    tmdb_id: tmdbId,
    title: metadataRecord.title || displayName,
    image: metadataRecord.image || null,
    type: type === 'Series' || type === 'tv' ? 'tv' : 'movie',
    season: season,
    episode: episode,
    quality: metadataRecord.quality || 'auto',
    file_name: displayName,
    local_file_path: `${segDir}/playlist.m3u8`,
    local_subtitle_path: localSubtitlePaths.length > 0 ? localSubtitlePaths[0].path : null,
    local_subtitle_paths: localSubtitlePaths,
    created_at: metadataRecord.created_at || new Date().toISOString(),
    status: 'downloading',
    progress: 0,
    total_segments: total,
    downloaded_segments: 0,
    file_size: 0
  }

  // Save download to Preferences DB
  await downloadDatabase.upsert(initialMetadata)

  await Filesystem.writeFile({
    path: `${segDir}/metadata.json`,
    data: JSON.stringify(initialMetadata, null, 2),
    directory: STORAGE_DIR,
    encoding: 'utf8'
  }).catch(e => debug('Failed to write initial metadata.json', e))

  // Download init segments
  if (playlist.initSegments.length > 0) {
    onProgress(0, 'Downloading init segment...')
    for (let idx = 0; idx < playlist.initSegments.length; idx++) {
      const initUrl = playlist.initSegments[idx].uri
      debug(`Downloading init segment: ${initUrl}`)
      await downloadSegmentWithRetry(`${segDir}/init.mp4`, initUrl, isNative)
    }
  }

  // Download encryption keys
  for (let idx = 0; idx < playlist.keys.length; idx++) {
    const key = playlist.keys[idx]
    if (key.method === 'AES-128' && key.uri) {
      debug(`Downloading AES-128 key ${idx}: ${key.uri}`)
      onProgress(0, `Downloading encryption key...`)
      await downloadSegmentWithRetry(`${segDir}/key_${idx}.bin`, key.uri, isNative)
    }
  }

  // Download TS Segments with concurrency queue
  const CONCURRENCY = isNative ? 3 : 2 // Lower concurrency to prevent hitting 429 rate limits
  let completed = 0
  let failed = false
  let currentIdx = 0
  let accumulatedSize = 0
  let errorOccurred = null
  let globalResumeTime = 0

  const updateGlobalRateLimit = () => {
    // Wait 8 seconds before resuming worker requests if we hit a 429 rate limit
    globalResumeTime = Date.now() + 8000
  }

  const worker = async (workerId) => {
    // Stagger worker start times to prevent hitting rate limits due to simultaneous requests
    await sleep(workerId * 350)

    while (!failed) {
      // Check global rate limit cooldown
      while (Date.now() < globalResumeTime) {
        const waitMs = globalResumeTime - Date.now()
        if (waitMs > 0) {
          debug(`Worker ${workerId} waiting for global rate limit cooldown: ${waitMs}ms`)
          await sleep(waitMs)
        }
      }

      let i
      if (currentIdx < total) {
        i = currentIdx++
      } else {
        break
      }

      const seg = playlist.segments[i]
      const destPath = `${segDir}/${String(i).padStart(5, '0')}.ts`

      try {
        // Resume support: check if file already exists with size > 0
        const stats = await Filesystem.stat({ path: destPath, directory: STORAGE_DIR }).catch(() => null)
        let size = 0
        if (stats && stats.size && stats.size > 0) {
          size = stats.size
        } else {
          size = await downloadSegmentWithRetry(destPath, seg.url, isNative, 5, updateGlobalRateLimit)
        }

        accumulatedSize += size
        completed++
        const pct = Math.round((completed / total) * 100)
        onProgress(pct, `${completed}/${total} segments`)

        if (completed % Math.max(1, Math.round(total * 0.05)) === 0 || completed === total) {
          await downloadDatabase.updateProgress(initialMetadata.id, pct, completed, accumulatedSize, 'downloading')

          const progressMeta = {
            ...initialMetadata,
            status: 'downloading',
            progress: pct,
            downloaded_segments: completed,
            file_size: accumulatedSize
          }
          await Filesystem.writeFile({
            path: `${segDir}/metadata.json`,
            data: JSON.stringify(progressMeta, null, 2),
            directory: STORAGE_DIR,
            encoding: 'utf8'
          }).catch(() => {})
        }
      } catch (e) {
        debug(`[HLS-DL] Segment ${i} download failed after retries:`, e)
        failed = true
        errorOccurred = e
        break
      }
    }
  }

  const workers = []
  for (let w = 0; w < Math.min(CONCURRENCY, total); w++) {
    workers.push(worker(w))
  }
  await Promise.all(workers)

  if (failed || errorOccurred) {
    const progressPct = Math.round((completed / total) * 100)
    await downloadDatabase.updateProgress(initialMetadata.id, progressPct, completed, accumulatedSize, 'failed')

    const failedMeta = {
      ...initialMetadata,
      status: 'failed',
      progress: progressPct,
      downloaded_segments: completed,
      file_size: accumulatedSize
    }
    await Filesystem.writeFile({
      path: `${segDir}/metadata.json`,
      data: JSON.stringify(failedMeta, null, 2),
      directory: STORAGE_DIR,
      encoding: 'utf8'
    }).catch(() => {})
    throw errorOccurred || new Error('Download aborted due to segment failure')
  }

  // Integrity Check
  onProgress(95, 'Verifying download integrity...')
  debug('Verifying integrity of downloaded segments...')
  let verifiedSize = 0
  for (let i = 0; i < total; i++) {
    const destPath = `${segDir}/${String(i).padStart(5, '0')}.ts`
    const stats = await Filesystem.stat({ path: destPath, directory: STORAGE_DIR }).catch(() => null)
    if (!stats || !stats.size || stats.size === 0) {
      const errorMsg = `Integrity check failed: Segment ${i} is missing or 0 bytes.`
      debug(errorMsg)
      await downloadDatabase.updateProgress(initialMetadata.id, Math.round((completed / total) * 100), completed, accumulatedSize, 'failed')
      throw new Error(errorMsg)
    }
    verifiedSize += stats.size
  }
  accumulatedSize = verifiedSize

  onProgress(97, 'Generating local playlist...')

  // Generate local playlist with relative paths
  let m3u8 = '#EXTM3U\n'

  // Add subtitle tracks
  for (let i = 0; i < localSubtitlePaths.length; i++) {
    const sub = localSubtitlePaths[i]
    const lang = `ara${i > 0 ? i : ''}`
    m3u8 += `#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="${sub.label}",LANGUAGE="${lang}",DEFAULT=${i === 0 ? 'YES' : 'NO'},AUTOSELECT=${i === 0 ? 'YES' : 'NO'},URI="sub_${i}.vtt"\n`
  }

  m3u8 += `#EXT-X-PLAYLIST-TYPE:VOD\n`
  m3u8 += `#EXT-X-TARGETDURATION:${Math.ceil(playlist.targetDuration)}\n`
  m3u8 += `#EXT-X-VERSION:${Math.max(playlist.version, playlist.keys.length > 0 ? 3 : 3)}\n`
  m3u8 += `#EXT-X-MEDIA-SEQUENCE:0\n`

  if (playlist.initSegments.length > 0) {
    m3u8 += `#EXT-X-MAP:URI="init.mp4"\n`
  }

  let nextKeyIdx = 0
  for (const seg of playlist.segments) {
    while (nextKeyIdx < playlist.keys.length && playlist.keys[nextKeyIdx].startIdx === seg.index) {
      const key = playlist.keys[nextKeyIdx]
      if (key.method === 'AES-128') {
        let keyLine = `#EXT-X-KEY:METHOD=AES-128,URI="key_${nextKeyIdx}.bin"`
        if (key.iv) keyLine += `,IV=${key.iv}`
        m3u8 += keyLine + '\n'
      } else {
        m3u8 += key.raw + '\n'
      }
      nextKeyIdx++
    }
    if (seg.discontinuity) m3u8 += '#EXT-X-DISCONTINUITY\n'
    m3u8 += `#EXTINF:${seg.duration.toFixed(4)},\n${String(seg.index).padStart(5, '0')}.ts\n`
  }

  m3u8 += '#EXT-X-ENDLIST\n'

  await Filesystem.writeFile({
    path: `${segDir}/playlist.m3u8`,
    data: m3u8,
    directory: STORAGE_DIR,
    encoding: 'utf8'
  })

  // Write final metadata
  const finalMetadata = {
    ...initialMetadata,
    status: 'completed',
    progress: 100,
    downloaded_segments: total,
    file_size: accumulatedSize
  }

  await downloadDatabase.upsert(finalMetadata)

  await Filesystem.writeFile({
    path: `${segDir}/metadata.json`,
    data: JSON.stringify(finalMetadata, null, 2),
    directory: STORAGE_DIR,
    encoding: 'utf8'
  }).catch(() => {})

  onProgress(100, 'Complete')
  debug('Download complete. Local playlist written successfully!')

  return `${segDir}/playlist.m3u8`
}

export async function getDownloadQualities(tmdbId, type, season, episode) {
  try {
    const data = await fetchVariants(tmdbId, type, season, episode)
    if (!data.variants || data.variants.length === 0) {
      throw new Error('No quality variants available')
    }
    return { variants: data.variants, isMaster: true }
  } catch (e) {
    console.error('[HLS-DL] getDownloadQualities failed', e)
    throw e;
  }
}
