import { Capacitor } from '@capacitor/core'
import { Filesystem, Directory } from '@capacitor/filesystem'

const _store = new Map()

function ensureDir(path) {
  const parts = path.split('/').filter(Boolean)
  let acc = ''
  for (const p of parts) {
    acc += '/' + p
    if (!_store.has(acc)) {
      _store.set(acc, { type: 'dir', children: [] })
    }
  }
}

Capacitor.isNativePlatform = () => true

const origDownloadFile = Filesystem.downloadFile
const origMkdir = Filesystem.mkdir
const origWriteFile = Filesystem.writeFile
const origStat = Filesystem.stat
const origReaddir = Filesystem.readdir
const origReadFile = Filesystem.readFile
const origDeleteFile = Filesystem.deleteFile
const origRmdir = Filesystem.rmdir

Filesystem.mkdir = async (opts) => {
  if (Capacitor.isNativePlatform() && !('__mock' in navigator)) {
    navigator.__mock = true
  }
  try { return await origMkdir(opts) } catch (e) {
    ensureDir(opts.path)
    return {}
  }
}

Filesystem.writeFile = async (opts) => {
  try { return await origWriteFile(opts) } catch (e) {
    ensureDir(opts.path.substring(0, opts.path.lastIndexOf('/')))
    _store.set(opts.path, { type: 'file', data: opts.data, size: opts.data.length })
    return {}
  }
}

Filesystem.stat = async (opts) => {
  try { return await origStat(opts) } catch (e) {
    const entry = _store.get(opts.path)
    if (!entry) throw new Error('File not found: ' + opts.path)
    return { size: entry.size || 0 }
  }
}

Filesystem.readdir = async (opts) => {
  try { return await origReaddir(opts) } catch (e) {
    const prefix = opts.path.endsWith('/') ? opts.path : opts.path + '/'
    const files = []
    for (const key of _store.keys()) {
      if (key.startsWith(prefix) && key !== opts.path) {
        const rest = key.slice(prefix.length)
        if (rest && !rest.includes('/')) {
          files.push({ name: rest, type: _store.get(key).type === 'dir' ? 'directory' : 'file', size: _store.get(key).size || 0 })
        }
      }
    }
    return { files }
  }
}

Filesystem.readFile = async (opts) => {
  try { return await origReadFile(opts) } catch (e) {
    const entry = _store.get(opts.path)
    if (!entry) throw new Error('File not found: ' + opts.path)
    return { data: entry.data }
  }
}

Filesystem.downloadFile = async (opts) => {
  try { return await origDownloadFile(opts) } catch (e) {
    ensureDir(opts.path.substring(0, opts.path.lastIndexOf('/')))
    const res = await fetch(opts.url, { headers: { Referer: 'https://apiplayer.ru/' } })
    const blob = await res.blob()
    const b64 = await new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onloadend = () => resolve(reader.result.split(',')[1])
      reader.onerror = reject
      reader.readAsDataURL(blob)
    })
    _store.set(opts.path, { type: 'file', data: b64, size: blob.size })
    return { path: opts.path, size: blob.size }
  }
}

Filesystem.deleteFile = async (opts) => {
  try { return await origDeleteFile(opts) } catch (e) {
    _store.delete(opts.path)
    return {}
  }
}

Filesystem.rmdir = async (opts) => {
  try { return await origRmdir(opts) } catch (e) {
    for (const key of _store.keys()) {
      if (key.startsWith(opts.path)) _store.delete(key)
    }
    return {}
  }
}
