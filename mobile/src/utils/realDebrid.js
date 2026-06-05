const PROXY_URL = 'https://ljmqbsmpfmzzhrilctgv.supabase.co/functions/v1/real-debrid-proxy'

function getToken() {
  const token = localStorage.getItem('rd_api_token')
  if (!token) throw new Error('RD_API_TOKEN_MISSING')
  return token
}

async function rdCall(action, params = null) {
  const token = getToken()
  const res = await fetch(PROXY_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, token, params }),
  })
  const data = await res.json()
  if (!res.ok || data.error) throw new Error(data.error || `RD error: ${res.status}`)
  if (data.status === 'error') throw new Error(`RD error: ${data.error || 'unknown'}`)
  return data
}

export async function addMagnet(magnet) {
  return rdCall('torrents/addMagnet', { magnet })
}

export async function selectFiles(torrentId) {
  return rdCall(`torrents/selectFiles/${torrentId}`, { files: 'all' })
}

export async function getTorrentInfo(torrentId) {
  return rdCall(`torrents/info/${torrentId}`)
}

export async function unrestrictLink(link) {
  return rdCall('unrestrict/link', { link })
}

export async function waitForTorrentReady(torrentId, onProgress) {
  while (true) {
    const info = await getTorrentInfo(torrentId)
    if (info.status === 'downloaded') return info
    if (['error', 'magnet_error', 'dead'].includes(info.status)) {
      throw new Error(`Torrent failed: ${info.status}`)
    }
    if (onProgress) onProgress(info.progress || 0, info.speed || '0')
    await new Promise(r => setTimeout(r, 2000))
  }
}

export async function downloadWithRealDebrid(magnet, onProgress) {
  const addResult = await addMagnet(magnet)
  if (!addResult.id) throw new Error('No torrent ID from Real-Debrid')
  await selectFiles(addResult.id)
  const info = await waitForTorrentReady(addResult.id, onProgress)
  if (!info.links?.length) throw new Error('No download links from Real-Debrid')
  let downloadUrl = info.links[0]
  try {
    const unrestricted = await unrestrictLink(downloadUrl)
    if (unrestricted.download) downloadUrl = unrestricted.download
  } catch {}
  return { downloadUrl, filename: info.filename || 'video.mp4' }
}
