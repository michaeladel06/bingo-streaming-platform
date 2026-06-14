import { registerPlugin } from '@capacitor/core'
import { Capacitor } from '@capacitor/core'

/**
 * Native Background Download Plugin
 * 
 * This plugin delegates downloads to a native Android Foreground Service
 * that continues downloading even when the app is closed/killed.
 * 
 * Falls back gracefully if the native plugin isn't available (e.g., web/electron).
 */
const BackgroundDownload = Capacitor.isNativePlatform()
  ? registerPlugin('BackgroundDownload', {
      // Web fallback - will throw, caught by JS wrapper
      web: () => ({
        startDownload: async () => { throw new Error('Not available on web') },
        cancelDownload: async () => {},
        cancelAll: async () => {},
        getActiveDownloads: async () => ({ downloads: [] }),
        isServiceRunning: async () => ({ running: false }),
      }),
    })
  : null

// Event name constants - must match notifyListeners keys in Java plugin
const EVENTS = {
  DOWNLOAD_PROGRESS: 'downloadProgress',
  DOWNLOAD_COMPLETE: 'downloadComplete',
  DOWNLOAD_ERROR: 'downloadError',
}

class BackgroundDownloadManager {
  constructor() {
    this._enabled = Capacitor.isNativePlatform() && !!BackgroundDownload
    this._listeners = new Map()
    this._activeDownloads = new Map()

    if (this._enabled) {
      this._setupListeners()
    }
  }

  get enabled() {
    return this._enabled
  }

  _setupListeners() {
    if (!this._enabled) return

    try {
      BackgroundDownload.addListener(EVENTS.DOWNLOAD_PROGRESS, (data) => {
        const { downloadId, progress, status, downloadedBytes, totalBytes } = data
        this._activeDownloads.set(downloadId, { progress, status, downloadedBytes, totalBytes })
        this._emit(downloadId, 'progress', data)
      })

      BackgroundDownload.addListener(EVENTS.DOWNLOAD_COMPLETE, (data) => {
        const { downloadId, playlistPath } = data
        this._activeDownloads.delete(downloadId)
        this._emit(downloadId, 'complete', data)
      })

      BackgroundDownload.addListener(EVENTS.DOWNLOAD_ERROR, (data) => {
        const { downloadId, error } = data
        this._activeDownloads.delete(downloadId)
        this._emit(downloadId, 'error', data)
      })
    } catch (e) {
      console.warn('[BackgroundDownload] Failed to setup listeners:', e)
      this._enabled = false
    }
  }

  /**
   * Start a background download using the native Foreground Service.
   * 
   * @param {Object} params
   * @param {string} params.downloadId - Unique download identifier
   * @param {string} params.tmdbId - TMDB ID
   * @param {string} params.title - Display title
   * @param {string} params.type - 'movie' | 'tv'
   * @param {number} params.season - Season number (for TV)
   * @param {number} params.episode - Episode number (for TV)
   * @param {string} params.quality - Quality label
   * @param {string} params.image - Poster image URL
   * @param {string} params.variantUrl - Direct URL to variant .m3u8 playlist
   * @param {string} params.displayName - Safe file name
   * @param {string[]} [params.segments] - Pre-parsed segment URLs (optional)
   * @param {Array<{url: string, label: string}>} [params.subtitles] - Subtitle sources
   * @param {function} [params.onProgress] - Progress callback (pct, status)
   * @param {function} [params.onComplete] - Completion callback
   * @param {function} [params.onError] - Error callback
   */
  async startDownload(params) {
    if (!this._enabled) {
      throw new Error('Background download not available on this platform')
    }

    const {
      downloadId,
      tmdbId,
      title,
      type,
      season,
      episode,
      quality,
      image,
      variantUrl,
      displayName,
      segments,
      subtitles,
      onProgress,
      onComplete,
      onError,
    } = params

    if (!downloadId || !variantUrl) {
      throw new Error('downloadId and variantUrl are required')
    }

    // Store callbacks
    this._on(downloadId, 'progress', onProgress)
    this._on(downloadId, 'complete', onComplete)
    this._on(downloadId, 'error', onError)

    try {
      await BackgroundDownload.startDownload({
        downloadId,
        tmdbId: tmdbId || '',
        title: title || '',
        type: type || 'movie',
        season: season || 0,
        episode: episode || 0,
        quality: quality || 'Auto',
        image: image || '',
        variantUrl,
        displayName: displayName || title || downloadId,
        segments: segments || [],
        subtitles: subtitles || [],
      })

      this._activeDownloads.set(downloadId, {
        progress: 0,
        status: 'starting',
        downloadedBytes: 0,
        totalBytes: 0,
      })

      return true
    } catch (e) {
      console.error('[BackgroundDownload] Failed to start download:', e)
      this._off(downloadId)
      throw e
    }
  }

  /**
   * Cancel a specific download
   */
  async cancelDownload(downloadId) {
    if (!this._enabled) return
    try {
      await BackgroundDownload.cancelDownload({ downloadId })
    } catch (e) {
      console.warn('[BackgroundDownload] Cancel failed:', e)
    }
    this._activeDownloads.delete(downloadId)
    this._off(downloadId)
  }

  /**
   * Cancel all active downloads
   */
  async cancelAll() {
    if (!this._enabled) return
    try {
      await BackgroundDownload.cancelAll()
    } catch (e) {
      console.warn('[BackgroundDownload] Cancel all failed:', e)
    }
    this._activeDownloads.clear()
    this._listeners.clear()
  }

  /**
   * Get active download info from the service
   */
  async getActiveDownloads() {
    if (!this._enabled) return []
    try {
      const result = await BackgroundDownload.getActiveDownloads()
      return result.downloads || []
    } catch (e) {
      console.warn('[BackgroundDownload] Get active failed:', e)
      return []
    }
  }

  /**
   * Check if the background service is running
   */
  async isServiceRunning() {
    if (!this._enabled) return false
    try {
      const result = await BackgroundDownload.isServiceRunning()
      return result.running || false
    } catch {
      return false
    }
  }

  // --- Internal event management ---

  _on(id, event, callback) {
    if (!callback) return
    if (!this._listeners.has(id)) {
      this._listeners.set(id, {})
    }
    this._listeners.get(id)[event] = callback
  }

  _off(id) {
    this._listeners.delete(id)
  }

  _emit(id, event, data) {
    const callbacks = this._listeners.get(id)
    if (callbacks && callbacks[event]) {
      try {
        callbacks[event](data)
      } catch (e) {
        console.warn('[BackgroundDownload] Callback error:', e)
      }
    }
  }
}

// Singleton
export const backgroundDownload = new BackgroundDownloadManager()