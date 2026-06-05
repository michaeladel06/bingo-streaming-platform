import { create } from 'zustand'
import { downloadFromStream, getDownloadQualities } from '../utils/streamDownload'
import { downloadDatabase } from '../utils/downloadDatabase'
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

export const useDownloadStore = create((set, get) => ({
  // Object mapping downloadId -> { id, title, progress, speed, status, quality, image }
  activeDownloads: {},

  // Set of cancelled download IDs to signal stream Downloader to stop
  cancelledDownloads: new Set(),

  isCancelled: (id) => {
    return get().cancelledDownloads.has(id)
  },

  startDownload: async (tmdbId, type, title, season, episode, variantUrl, metadataRecord = {}) => {
    const isTv = type === 'Series' || type === 'tv'
    const safeTitle = (title || 'Unknown').replace(/[/\\?%*:|"<>]/g, '')
    const downloadId = isTv ? `${tmdbId}_S${season}E${episode}` : `${tmdbId}`
    const displayTitle = isTv ? `${title} S${season}E${episode}` : title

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
            image: metadataRecord.image || null
          }
        }
      }
    })

    // Setup Local Notification Channel for Downloads (if native)
    if (Capacitor.isNativePlatform()) {
      try {
        await LocalNotifications.createChannel({
          id: 'downloads',
          name: 'Downloads',
          description: 'Notifications for offline video downloads',
          importance: 3, // HIGH importance is 4, DEFAULT/MEDIUM is 3
          visibility: 1,
          vibration: false,
          sound: null
        }).catch(() => {})
      } catch (e) {
        console.warn('[DownloadStore] LocalNotifications channel creation failed', e)
      }
    }

    const notifId = getNotificationId(downloadId)
    let lastLoggedPct = -1

    const updateNotification = async (pct, statusText) => {
      if (!Capacitor.isNativePlatform()) return
      // Throttle notification updates: only update at start, every 5%, or complete
      if (pct !== 0 && pct !== 100 && pct - lastLoggedPct < 5) return
      lastLoggedPct = pct

      try {
        await LocalNotifications.schedule({
          notifications: [{
            id: notifId,
            title: displayTitle,
            body: pct === 100 ? 'Download complete! Ready to watch offline.' : `Downloading... ${pct}% (${statusText})`,
            channelId: 'downloads',
            smallIcon: 'ic_stat_notify',
            iconColor: '#e50914',
            ongoing: pct < 100, // ongoing notification while downloading
            autoCancel: pct === 100,
            schedule: { at: new Date(Date.now() + 50) }
          }]
        }).catch(() => {})
      } catch (e) {
        console.warn('[DownloadStore] Failed to update local notification', e)
      }
    }

    // Resolve subtitles off-thread inside startDownload to avoid blocking UI
    let subtitles = []
    try {
      // Lazy fetch Arabic subtitles from OpenSubtitles via helper in Detail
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

    try {
      updateNotification(0, 'Initializing...')
      await downloadFromStream(
        tmdbId,
        type,
        isTv ? `${safeTitle} S${season}E${episode}` : safeTitle,
        season,
        episode,
        (pct, msg) => {
          // Check if user cancelled this download
          if (get().cancelledDownloads.has(downloadId)) {
            throw new Error('Cancelled by user')
          }

          // Update store state
          set(state => {
            if (!state.activeDownloads[downloadId]) return {} // Already cleared/deleted
            return {
              activeDownloads: {
                ...state.activeDownloads,
                [downloadId]: {
                  ...state.activeDownloads[downloadId],
                  progress: pct,
                  speed: msg
                }
              }
            }
          })

          // Post progress to local notification
          updateNotification(pct, msg)
        },
        variantUrl,
        {
          title: title,
          image: metadataRecord.image || '',
          id: downloadId,
          quality: metadataRecord.quality || 'Auto',
          subtitles: subtitles.length > 0 ? subtitles : (metadataRecord.subtitles || [])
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
              status: 'completed'
            }
          }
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
              status: isCancelledError ? 'cancelled' : 'failed'
            }
          }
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
                ongoing: false
              }]
            }).catch(() => {})
          }
        } catch (notifErr) {
          console.warn('[DownloadStore] Error posting failure notification', notifErr)
        }
      }
    }
  },

  cancelDownload: (id) => {
    set(state => {
      const nextCancelled = new Set(state.cancelledDownloads)
      nextCancelled.add(id)

      const nextActive = { ...state.activeDownloads }
      if (nextActive[id]) {
        nextActive[id] = {
          ...nextActive[id],
          status: 'cancelled',
          speed: 'Cancelled'
        }
      }

      return {
        cancelledDownloads: nextCancelled,
        activeDownloads: nextActive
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
  }
}))
