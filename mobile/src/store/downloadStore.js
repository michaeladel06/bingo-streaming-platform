import { create } from 'zustand'
import { downloadFromStream, getDownloadQualities } from '../utils/streamDownload'
import { downloadDatabase } from '../utils/downloadDatabase'
import { backgroundDownload } from '../utils/backgroundDownload'
import { LocalNotifications } from '@capacitor/local-notifications'
import { Capacitor } from '@capacitor/core'

// Simple string hash to generate a stable 32-bit integer for notification IDs
function getNotificationId(stringId) {
  let hash = 0
  for (let i = 0; i < stringId.length; i++) {
    hash = stringId.charCodeAt(i) + ((hash << 5) - hash)
  }
  return Math.abs(hash % 1000000)
}

// Convert store state to the format used by background download
function makeDownloadId(tmdbId, type, season, episode) {
  const isTv = type === 'Series' || type === 'tv'
  return isTv ? `${tmdbId}_S${season}E${episode}` : `${tmdbId}`
}

export const useDownloadStore = create((set, get) => ({
  // Object mapping downloadId -> { id, title, progress, speed, status, quality, image }
  activeDownloads: {},

  // Set of cancelled download IDs to signal stream Downloader to stop
  cancelledDownloads: new Set(),

  isCancelled: (id) => {
    return get().cancelledDownloads.has(id)
  },

  /**
   * Sync with native background download service on app startup.
   * Checks if any downloads were running while the app was closed.
   */
  syncWithBackgroundService: async () => {
    if (!backgroundDownload.enabled) return

    try {
      const activeBgDownloads = await backgroundDownload.getActiveDownloads()
      if (activeBgDownloads.length > 0) {
        console.log('[DownloadStore] Found active background downloads:', activeBgDownloads.length)

        set(state => {
          const newActive = { ...state.activeDownloads }
          for (const dl of activeBgDownloads) {
            if (!newActive[dl.downloadId]) {
              newActive[dl.downloadId] = {
                id: dl.downloadId,
                title: dl.title || dl.downloadId,
                progress: dl.progress || 0,
                speed: dl.status || 'downloading',
                status: dl.status === 'completed' ? 'completed' : 'downloading',
                quality: 'Auto',
                image: null,
                _isNative: true,
              }
            }
          }
          return { activeDownloads: newActive }
        })
      }
    } catch (e) {
      console.warn('[DownloadStore] Failed to sync with background service:', e)
    }
  },

  startDownload: async (tmdbId, type, title, season, episode, variantUrl, metadataRecord = {}) => {
    const isTv = type === 'Series' || type === 'tv'
    const safeTitle = (title || 'Unknown').replace(/[/\\?%*:|"<>]/g, '')
    const downloadId = makeDownloadId(tmdbId, type, season, episode)
    const displayTitle = isTv ? `${title} S${season}E${episode}` : title
    const displayName = isTv ? `${safeTitle} S${season}E${episode}` : safeTitle

    // Don't start duplicate downloads
    if (get().activeDownloads[downloadId]) {
      console.log(`[DownloadStore] Download ${downloadId} is already running.`)
      return
    }

    // Clean cancellation flag if retrying
    set(state => {
      const nextCancelled = new Set(state.cancelledDownloads)
      nextCancelled.delete(downloadId)
      return {
        cancelledDownloads: nextCancelled,
        activeDownloads: {
          ...state.activeDownloads,
          [downloadId]: {
            id: downloadId,
            title: displayTitle,
            progress: 0,
            speed: 'Preparing...',
            status: 'downloading',
            quality: metadataRecord.quality || 'Auto',
            image: metadataRecord.image || null,
            _isNative: false,
          }
        }
      }
    })

    // Resolve subtitles (same as before)
    let subtitles = []
    try {
      const fetchArabicSubtitles = async (imdb_id, season_number, episode_number) => {
        if (!imdb_id) return []
        try {
          const OS_API_KEY = 'uLAesniNzOVJdydKxXURsh63wqiOaoH1'
          const params = new URLSearchParams({
            languages: 'ar',
            order_by: 'download_count',
            order_direction: 'desc'
          })
          params.set('imdb_id', imdb_id.replace('tt', ''))
          if (season_number) params.set('season_number', String(season_number))
          if (episode_number) params.set('episode_number', String(episode_number))

          const res = await fetch(`https://api.opensubtitles.com/api/v1/subtitles?${params}`, {
            headers: { 'Api-Key': OS_API_KEY, 'User-Agent': 'BingoApp v1' }
          })
          if (!res.ok) return []
          const data = await res.json()
          return (data.data || []).slice(0, 5).map((item, i) => ({
            fileId: item.attributes?.files?.[0]?.file_id,
            label: item.attributes?.release ? `عربي - ${item.attributes.release.toUpperCase().substring(0, 15)}` : `عربي ${i + 1}`
          })).filter(s => s.fileId)
        } catch { return [] }
      }

      const resolveVttUrl = async (fileId) => {
        try {
          const OS_API_KEY = 'uLAesniNzOVJdydKxXURsh63wqiOaoH1'
          const VTT_PROXY = 'https://ljmqbsmpfmzzhrilctgv.supabase.co/functions/v1/get-subtitles/'
          const dlRes = await fetch('https://api.opensubtitles.com/api/v1/download', {
            method: 'POST',
            headers: { 'Api-Key': OS_API_KEY, 'User-Agent': 'BingoApp v1', 'Content-Type': 'application/json' },
            body: JSON.stringify({ file_id: fileId })
          })
          if (!dlRes.ok) return null
          const dlData = await dlRes.json()
          if (!dlData.link) return null
          const b64 = btoa(dlData.link).replace(/=/g, '')
          return `${VTT_PROXY}${b64}.vtt`
        } catch { return null }
      }

      if (metadataRecord.imdb_id) {
        set(state => ({
          activeDownloads: {
            ...state.activeDownloads,
            [downloadId]: { ...state.activeDownloads[downloadId], speed: 'Fetching Arabic Subtitles...' }
          }
        }))
        const subs = await fetchArabicSubtitles(metadataRecord.imdb_id, season, episode)
        for (const sub of subs) {
          const vtt = await resolveVttUrl(sub.fileId)
          if (vtt) subtitles.push({ url: vtt, label: sub.label })
        }
      }
    } catch (subErr) {
      console.warn('[DownloadStore] Failed to resolve subtitles', subErr)
    }

    // --- TRY NATIVE BACKGROUND DOWNLOAD FIRST ---
    if (backgroundDownload.enabled) {
      try {
        // Try to use the native Foreground Service
        // For native, we pass segments pre-parsed. But we need the variant URL first.
        let actualVariantUrl = variantUrl

        // If no variant URL provided, resolve it first (this is quick - just fetches the stream URL)
        if (!actualVariantUrl) {
          set(state => ({
            activeDownloads: {
              ...state.activeDownloads,
              [downloadId]: { ...state.activeDownloads[downloadId], speed: 'Resolving stream...' }
            }
          }))
          try {
            const data = await getDownloadQualities(tmdbId, type, season, episode)
            actualVariantUrl = data.variants?.[0]?.url
          } catch (resolveErr) {
            console.warn('[DownloadStore] Failed to resolve stream URL, falling back to JS download:', resolveErr)
            actualVariantUrl = null
          }
        }

        if (actualVariantUrl) {
          // Pass to native background service - it will fetch the playlist, parse segments,
          // and download everything in the Foreground Service
          await backgroundDownload.startDownload({
            downloadId,
            tmdbId,
            title,
            type,
            season: season || 0,
            episode: episode || 0,
            quality: metadataRecord.quality || 'Auto',
            image: metadataRecord.image || '',
            variantUrl: actualVariantUrl,
            displayName,
            subtitles: subtitles.length > 0 ? subtitles : (metadataRecord.subtitles || []),
            onProgress: (data) => {
              // Update store from native progress
              set(state => {
                if (!state.activeDownloads[downloadId]) return {}
                return {
                  activeDownloads: {
                    ...state.activeDownloads,
                    [downloadId]: {
                      ...state.activeDownloads[downloadId],
                      progress: data.progress || 0,
                      speed: data.status || 'Downloading...',
                      _isNative: true,
                    }
                  }
                }
              })
            },
            onComplete: (data) => {
              set(state => {
                if (!state.activeDownloads[downloadId]) return {}
                return {
                  activeDownloads: {
                    ...state.activeDownloads,
                    [downloadId]: {
                      ...state.activeDownloads[downloadId],
                      progress: 100,
                      speed: 'Complete',
                      status: 'completed',
                      _isNative: true,
                    }
                  }
                }
              })
              // Sync with filesystem DB
              setTimeout(() => downloadDatabase.syncWithFilesystem(), 1000)
            },
            onError: (data) => {
              set(state => {
                if (!state.activeDownloads[downloadId]) return {}
                return {
                  activeDownloads: {
                    ...state.activeDownloads,
                    [downloadId]: {
                      ...state.activeDownloads[downloadId],
                      speed: `Failed: ${data.error || 'Unknown error'}`,
                      status: 'failed',
                      _isNative: true,
                    }
                  }
                }
              })
            },
          })

          // Mark that this is a native download
          set(state => ({
            activeDownloads: {
              ...state.activeDownloads,
              [downloadId]: {
                ...state.activeDownloads[downloadId],
                speed: 'Downloading in background...',
                _isNative: true,
              }
            }
          }))

          console.log('[DownloadStore] Native background download started:', downloadId)
          return // Native download started successfully
        }
      } catch (nativeErr) {
        console.warn('[DownloadStore] Native download failed, falling back to JS:', nativeErr)
        // Fall through to JS download
      }
    }

    // --- FALLBACK: JS-BASED DOWNLOAD (original code) ---
    // Setup Local Notification Channel
    if (Capacitor.isNativePlatform()) {
      try {
        await LocalNotifications.createChannel({
          id: 'downloads',
          name: 'Downloads',
          description: 'Notifications for offline video downloads',
          importance: 3,
          visibility: 1,
          vibration: false,
          sound: null,
        }).catch(() => {})
      } catch (e) {
        console.warn('[DownloadStore] LocalNotifications channel creation failed', e)
      }
    }

    const notifId = getNotificationId(downloadId)
    let lastLoggedPct = -1

    const updateNotification = async (pct, statusText) => {
      if (!Capacitor.isNativePlatform()) return
      if (pct !== 0 && pct !== 100 && pct - lastLoggedPct < 5) return
      lastLoggedPct = pct

      try {
        await LocalNotifications.schedule({
          notifications: [{
            id: notifId,
            title: displayTitle,
            body: pct === 100
              ? 'Download complete! Ready to watch offline.'
              : `Downloading... ${pct}% (${statusText})`,
            channelId: 'downloads',
            smallIcon: 'ic_stat_notify',
            iconColor: '#e50914',
            ongoing: pct < 100,
            autoCancel: pct === 100,
            schedule: { at: new Date(Date.now() + 50) },
          }],
        }).catch(() => {})
      } catch (e) {
        console.warn('[DownloadStore] Failed to update local notification', e)
      }
    }

    try {
      updateNotification(0, 'Initializing...')
      await downloadFromStream(
        tmdbId,
        type,
        displayName,
        season,
        episode,
        (pct, msg) => {
          if (get().cancelledDownloads.has(downloadId)) {
            throw new Error('Cancelled by user')
          }

          set(state => {
            if (!state.activeDownloads[downloadId]) return {}
            return {
              activeDownloads: {
                ...state.activeDownloads,
                [downloadId]: {
                  ...state.activeDownloads[downloadId],
                  progress: pct,
                  speed: msg,
                },
              },
            }
          })

          updateNotification(pct, msg)
        },
        variantUrl,
        {
          title,
          image: metadataRecord.image || '',
          id: downloadId,
          quality: metadataRecord.quality || 'Auto',
          subtitles: subtitles.length > 0 ? subtitles : (metadataRecord.subtitles || []),
        }
      )

      // Mark Complete
      set(state => {
        if (!state.activeDownloads[downloadId]) return {}
        return {
          activeDownloads: {
            ...state.activeDownloads,
            [downloadId]: {
              ...state.activeDownloads[downloadId],
              progress: 100,
              speed: 'Complete',
              status: 'completed',
            },
          },
        }
      })
      updateNotification(100, 'Complete')
    } catch (e) {
      console.error('[DownloadStore] Download failed or cancelled:', e)
      const isCancelledError = e.message === 'Cancelled by user'

      set(state => {
        if (!state.activeDownloads[downloadId]) return {}
        return {
          activeDownloads: {
            ...state.activeDownloads,
            [downloadId]: {
              ...state.activeDownloads[downloadId],
              progress: isCancelledError ? 0 : state.activeDownloads[downloadId]?.progress || 0,
              speed: isCancelledError ? 'Cancelled' : `Failed: ${e.message}`,
              status: isCancelledError ? 'cancelled' : 'failed',
            },
          },
        }
      })

      if (Capacitor.isNativePlatform()) {
        try {
          if (isCancelledError) {
            await LocalNotifications.cancel({ notifications: [{ id: notifId }] }).catch(() => {})
          } else {
            await LocalNotifications.schedule({
              notifications: [{
                id: notifId,
                title: `${displayTitle} - Failed`,
                body: `Download failed: ${e.message}`,
                channelId: 'downloads',
                smallIcon: 'ic_stat_notify',
                iconColor: '#e50914',
                ongoing: false,
              }],
            }).catch(() => {})
          }
        } catch (notifErr) {
          console.warn('[DownloadStore] Error posting failure notification', notifErr)
        }
      }
    }
  },

  cancelDownload: async (id) => {
    // Also cancel via native plugin
    if (backgroundDownload.enabled) {
      await backgroundDownload.cancelDownload(id)
    }

    set(state => {
      const nextCancelled = new Set(state.cancelledDownloads)
      nextCancelled.add(id)

      const nextActive = { ...state.activeDownloads }
      if (nextActive[id]) {
        nextActive[id] = {
          ...nextActive[id],
          status: 'cancelled',
          speed: 'Cancelled',
        }
      }

      return {
        cancelledDownloads: nextCancelled,
        activeDownloads: nextActive,
      }
    })

    const notifId = getNotificationId(id)
    if (Capacitor.isNativePlatform()) {
      LocalNotifications.cancel({ notifications: [{ id: notifId }] }).catch(() => {})
    }
  },

  clearActiveDownload: (id) => {
    set(state => {
      const nextActive = { ...state.activeDownloads }
      delete nextActive[id]
      return { activeDownloads: nextActive }
    })
  },

  // Re-export for quality selection
  getDownloadQualities: async (tmdbId, type, season, episode) => {
    return getDownloadQualities(tmdbId, type, season, episode)
  },
}))