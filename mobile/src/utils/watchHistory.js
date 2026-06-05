import { Preferences } from '@capacitor/preferences'
import { supabase } from '../supabaseClient'

const PREFS_KEY = 'bingo_watch_history'
const MAX_ENTRIES = 100

async function readAll() {
  try {
    const { value } = await Preferences.get({ key: PREFS_KEY })
    return value ? JSON.parse(value) : []
  } catch (e) {
    console.warn('[watchHistory] readAll failed', e)
    return []
  }
}

async function writeAll(list) {
  try {
    await Preferences.set({ key: PREFS_KEY, value: JSON.stringify(list) })
  } catch (e) {
    console.warn('[watchHistory] writeAll failed', e)
  }
}

export const watchHistory = {
  async getAll() {
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const user = session?.user
      if (user) {
        // Fetch from Supabase
        const { data, error } = await supabase
          .from('watch_history')
          .select('*')
          .eq('user_id', user.id)
          .order('watched_at', { ascending: false })

        if (!error && data) {
          // Map database structure to local entry structure
          const list = data.map(item => ({
            id: item.content_id,
            type: item.type,
            tmdb_id: item.tmdb_id,
            title: item.title,
            image: item.image,
            progress: parseFloat(item.progress || 0),
            duration: parseFloat(item.duration || 0),
            season: item.season,
            episode: item.episode,
            watchedAt: item.watched_at ? new Date(item.watched_at).getTime() : Date.now()
          }))
          // Cache it locally
          await writeAll(list)
          return list
        }
      }
    } catch (e) {
      console.warn('[watchHistory] getAll from database failed, falling back to local storage', e)
    }
    // Fallback to local storage
    const list = await readAll()
    return list.sort((a, b) => (b.watchedAt || 0) - (a.watchedAt || 0))
  },

  async add(entry) {
    if (!entry || !entry.id) return
    
    // 1. Update local storage
    const list = await readAll()
    const filtered = list.filter(item => item.id !== entry.id)
    const newEntry = {
      id: entry.id,
      type: entry.type || 'movie',
      tmdb_id: entry.tmdb_id || null,
      title: entry.title || 'Untitled',
      image: entry.image || null,
      progress: typeof entry.progress === 'number' ? entry.progress : 0,
      duration: entry.duration || 0,
      season: entry.season || null,
      episode: entry.episode || null,
      watchedAt: Date.now()
    }
    filtered.unshift(newEntry)
    const trimmed = filtered.slice(0, MAX_ENTRIES)
    await writeAll(trimmed)

    // 2. Update Supabase if logged in
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const user = session?.user
      if (user) {
        await supabase.from('watch_history').upsert({
          user_id: user.id,
          content_id: entry.id,
          type: entry.type || 'movie',
          tmdb_id: entry.tmdb_id || null,
          title: entry.title || 'Untitled',
          image: entry.image || null,
          progress: typeof entry.progress === 'number' ? entry.progress : 0,
          duration: entry.duration || 0,
          season: entry.season || null,
          episode: entry.episode || null,
          watched_at: new Date().toISOString()
        }, { onConflict: 'user_id,content_id' })
      }
    } catch (e) {
      console.warn('[watchHistory] add to database failed', e)
    }
  },

  async updateProgress(id, progress, duration) {
    // 1. Update local storage
    const list = await readAll()
    const idx = list.findIndex(item => item.id === id)
    if (idx >= 0) {
      list[idx] = {
        ...list[idx],
        progress: typeof progress === 'number' ? progress : list[idx].progress,
        duration: typeof duration === 'number' ? duration : list[idx].duration,
        watchedAt: Date.now()
      }
      await writeAll(list)
    }

    // 2. Update Supabase
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const user = session?.user
      if (user) {
        await supabase.from('watch_history').update({
          progress: typeof progress === 'number' ? progress : undefined,
          duration: typeof duration === 'number' ? duration : undefined,
          watched_at: new Date().toISOString()
        }).eq('user_id', user.id).eq('content_id', id)
      }
    } catch (e) {
      console.warn('[watchHistory] updateProgress database failed', e)
    }
  },

  async remove(id) {
    // 1. Update local storage
    const list = await readAll()
    const filtered = list.filter(item => item.id !== id)
    await writeAll(filtered)

    // 2. Update Supabase
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const user = session?.user
      if (user) {
        await supabase.from('watch_history').delete().eq('user_id', user.id).eq('content_id', id)
      }
    } catch (e) {
      console.warn('[watchHistory] remove from database failed', e)
    }
  },

  async clear() {
    // 1. Update local storage
    await writeAll([])

    // 2. Update Supabase
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const user = session?.user
      if (user) {
        await supabase.from('watch_history').delete().eq('user_id', user.id)
      }
    } catch (e) {
      console.warn('[watchHistory] clear database failed', e)
    }
  }
}
