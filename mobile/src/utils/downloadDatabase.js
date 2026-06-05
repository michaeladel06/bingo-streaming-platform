import { Preferences } from '@capacitor/preferences'
import { Filesystem, Directory } from '@capacitor/filesystem'
import { Capacitor } from '@capacitor/core'

const STORAGE_DIR = Directory.Data
const BASE_PATH = 'downloads'
const PREFS_KEY = 'bingo_downloads'

// Simple Mutex to prevent race conditions during Preferences operations
class Mutex {
  constructor() {
    this._queue = Promise.resolve()
  }

  async runExclusive(task) {
    const next = this._queue.then(() => task())
    this._queue = next.catch(() => {})
    return next
  }
}

const mutex = new Mutex()

export const downloadDatabase = {
  /**
   * Retrieves all downloads from Preferences
   */
  async getAll() {
    try {
      const { value } = await Preferences.get({ key: PREFS_KEY })
      return value ? JSON.parse(value) : []
    } catch (e) {
      console.error('[DB] getAll failed', e)
      return []
    }
  },

  /**
   * Retrieves a download by ID
   */
  async getById(id) {
    const list = await this.getAll()
    return list.find(item => item.id === id) || null
  },

  /**
   * Upserts a record into the database
   */
  async upsert(record) {
    if (!record || !record.id) return
    return mutex.runExclusive(async () => {
      try {
        const { value } = await Preferences.get({ key: PREFS_KEY })
        const list = value ? JSON.parse(value) : []
        const existingIdx = list.findIndex(item => item.id === record.id)
        
        const mergedRecord = existingIdx >= 0 
          ? { ...list[existingIdx], ...record }
          : record

        if (existingIdx >= 0) {
          list[existingIdx] = mergedRecord
        } else {
          list.push(mergedRecord)
        }

        await Preferences.set({ key: PREFS_KEY, value: JSON.stringify(list) })
        return mergedRecord
      } catch (e) {
        console.error('[DB] upsert failed', e)
      }
    })
  },

  /**
   * Updates progress of a downloading record
   */
  async updateProgress(id, progress, downloadedSegments, fileSize, status = 'downloading') {
    return mutex.runExclusive(async () => {
      try {
        const { value } = await Preferences.get({ key: PREFS_KEY })
        const list = value ? JSON.parse(value) : []
        const existingIdx = list.findIndex(item => item.id === id)
        if (existingIdx >= 0) {
          list[existingIdx] = {
            ...list[existingIdx],
            progress,
            downloaded_segments: downloadedSegments,
            file_size: fileSize,
            status
          }
          await Preferences.set({ key: PREFS_KEY, value: JSON.stringify(list) })
        }
      } catch (e) {
        console.error('[DB] updateProgress failed', e)
      }
    })
  },

  /**
   * Removes a download record from the database
   */
  async remove(id) {
    return mutex.runExclusive(async () => {
      try {
        const { value } = await Preferences.get({ key: PREFS_KEY })
        const list = value ? JSON.parse(value) : []
        const filtered = list.filter(item => item.id !== id)
        await Preferences.set({ key: PREFS_KEY, value: JSON.stringify(filtered) })
      } catch (e) {
        console.error('[DB] remove failed', e)
      }
    })
  },

  /**
   * Reconciles Preferences database with actual filesystem contents
   */
  async syncWithFilesystem() {
    console.log('[DB] Syncing database with filesystem...')
    
    // Non-native environment relies solely on Preferences
    if (!Capacitor.isNativePlatform()) {
      return this.getAll()
    }

    return mutex.runExclusive(async () => {
      try {
        // Create base downloads folder if it doesn't exist
        await Filesystem.mkdir({ path: BASE_PATH, directory: STORAGE_DIR, recursive: true }).catch(() => {})

        // Read active directories inside downloads/
        const downloadsFolder = await Filesystem.readdir({
          path: BASE_PATH,
          directory: STORAGE_DIR
        }).catch(() => ({ files: [] }))

        const activeDownloads = []

        for (const entry of downloadsFolder.files) {
          const dirName = entry.name || entry || ''
          const dirPath = `${BASE_PATH}/${dirName}`

          // Check if playlist.m3u8 exists
          const hasPlaylist = await Filesystem.stat({
            path: `${dirPath}/playlist.m3u8`,
            directory: STORAGE_DIR
          }).then(() => true).catch(() => false)

          if (!hasPlaylist) {
            console.log(`[DB Sync] Directory '${dirName}' is missing playlist.m3u8. Skipping.`)
            continue
          }

          // Try to read metadata.json
          let metadata = null
          try {
            const metaFile = await Filesystem.readFile({
              path: `${dirPath}/metadata.json`,
              directory: STORAGE_DIR,
              encoding: 'utf8'
            })
            metadata = JSON.parse(metaFile.data)
          } catch (e) {
            console.log(`[DB Sync] Directory '${dirName}' missing metadata.json. Reconstructing...`)
          }

          // Count .ts segments inside this folder
          const dirContents = await Filesystem.readdir({
            path: dirPath,
            directory: STORAGE_DIR
          }).catch(() => ({ files: [] }))

          const tsFiles = dirContents.files.filter(f => {
            const name = f.name || f || ''
            return name.endsWith('.ts')
          })

          const segmentCount = tsFiles.length
          if (segmentCount === 0) {
            console.log(`[DB Sync] Directory '${dirName}' has 0 segment files. Skipping.`)
            continue
          }

          // Calculate actual size on disk
          let actualSize = 0
          for (const f of tsFiles) {
            actualSize += f.size || 0
          }

          // Discover subtitle files (sub_0.vtt, sub_1.vtt, ...) in directory
          const allFiles = dirContents.files.map(f => f.name || f || '')
          const subFiles = allFiles
            .filter(name => /^sub_\d+\.vtt$/.test(name))
            .sort((a, b) => {
              const idxA = parseInt(a.match(/\d+/)[0])
              const idxB = parseInt(b.match(/\d+/)[0])
              return idxA - idxB
            })

          // Build local_subtitle_paths — prefer labels from saved metadata
          const savedSubPaths = (metadata && metadata.local_subtitle_paths) || []
          const localSubtitlePaths = subFiles.map((fileName, i) => {
            const saved = savedSubPaths[i]
            return {
              path: `${dirPath}/${fileName}`,
              label: saved?.label || `Arabic ${i + 1}`
            }
          })

          // Legacy: also check for old-format single sub.vtt
          const hasSingleSub = allFiles.includes('sub.vtt')

          if (metadata) {
            metadata.local_file_path = `${dirPath}/playlist.m3u8`
            metadata.local_subtitle_path = localSubtitlePaths.length > 0
              ? localSubtitlePaths[0].path
              : (hasSingleSub ? `${dirPath}/sub.vtt` : null)
            metadata.local_subtitle_paths = localSubtitlePaths.length > 0
              ? localSubtitlePaths
              : (hasSingleSub ? [{ path: `${dirPath}/sub.vtt`, label: 'Arabic 1' }] : [])
            metadata.downloaded_segments = segmentCount
            metadata.file_size = actualSize

            // Re-validate completion
            if (metadata.total_segments && segmentCount >= metadata.total_segments) {
              metadata.status = 'completed'
              metadata.progress = 100
            } else if (metadata.status === 'completed') {
              // If marked completed but missing segments
              metadata.status = 'incomplete'
              metadata.progress = Math.round((segmentCount / (metadata.total_segments || segmentCount)) * 100)
            }
            activeDownloads.push(metadata)
          } else {
            // Reconstruct if missing
            const isTv = dirName.match(/S\d+E\d+/i)
            activeDownloads.push({
              id: dirName,
              tmdb_id: null,
              title: dirName.replace(/ S\d+E\d+/i, '').replace(/_/g, ' '),
              image: null,
              type: isTv ? 'tv' : 'movie',
              season: dirName.match(/S(\d+)E/i)?.[1] ? parseInt(dirName.match(/S(\d+)E/i)[1]) : null,
              episode: dirName.match(/E(\d+)/i)?.[1] ? parseInt(dirName.match(/E(\d+)/i)[1]) : null,
              quality: 'auto',
              file_name: dirName,
              local_file_path: `${dirPath}/playlist.m3u8`,
              local_subtitle_path: localSubtitlePaths.length > 0
                ? localSubtitlePaths[0].path
                : (hasSingleSub ? `${dirPath}/sub.vtt` : null),
              local_subtitle_paths: localSubtitlePaths.length > 0
                ? localSubtitlePaths
                : (hasSingleSub ? [{ path: `${dirPath}/sub.vtt`, label: 'Arabic 1' }] : []),
              created_at: new Date().toISOString(),
              status: 'completed',
              progress: 100,
              total_segments: segmentCount,
              downloaded_segments: segmentCount,
              file_size: actualSize
            })
          }
        }

        // Save reconciled downloads to Preferences
        await Preferences.set({ key: PREFS_KEY, value: JSON.stringify(activeDownloads) })
        console.log(`[DB Sync] Reconciled database. Active downloads: ${activeDownloads.length}`)
        return activeDownloads
      } catch (e) {
        console.error('[DB Sync] Critical error syncing database', e)
        // Fallback to whatever is already in Preferences
        const { value } = await Preferences.get({ key: PREFS_KEY })
        return value ? JSON.parse(value) : []
      }
    })
  }
}
