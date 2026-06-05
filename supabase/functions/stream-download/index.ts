// @ts-ignore: Deno import
import { serve } from "https://deno.land/std@0.168.0/http/server.ts"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
const EMBED_BASE = "https://apiplayer.ru"

interface Variant {
  bandwidth: number
  resolution: string
  url: string
}

function extractMplayerConfig(html: string): Record<string, unknown> {
  const match = html.match(/window\.__MPLAYER__\s*=\s*/)
  if (!match || match.index === undefined) throw new Error("Could not find player config")
  const jsonStart = match.index + match[0].length
  let depth = 0
  let endIdx = jsonStart
  for (let i = jsonStart; i < html.length; i++) {
    const ch = html[i]
    if (ch === '{') depth++
    else if (ch === '}') {
      depth--
      if (depth === 0) { endIdx = i + 1; break }
    } else if (ch === '"') {
      // skip string content
      i++
      while (i < html.length && !(html[i] === '"' && html[i - 1] !== '\\')) i++
    }
  }
  const rawJson = html.substring(jsonStart, endIdx).trim()
  try {
    return JSON.parse(rawJson)
  } catch {
    try {
      return (new Function(`return (${rawJson})`))()
    } catch (e) {
      throw new Error(`Failed to parse player config: ${(e as any).message}`)
    }
  }
}

async function resolveApiPlayer(tmdbId: number, type: string, season?: number, episode?: number): Promise<{ variants: Variant[]; bestUrl: string; bestQuality: string }> {
  const path = type === "tv"
    ? `/embed/tv/${tmdbId}/${season ?? 1}/${episode ?? 1}`
    : `/embed/movie/${tmdbId}`

  const res = await fetch(`${EMBED_BASE}${path}`, {
    headers: { "User-Agent": UA },
    redirect: "follow",
  })
  if (!res.ok) throw new Error(`Embed page returned ${res.status}`)
  const html = await res.text()

  const config = extractMplayerConfig(html)
  let masterUrl = config.vidsrcProxyUrl as string | null

  if (!masterUrl) {
    const pollUrl = config.harvestPollUrl as string | null
    if (!pollUrl) throw new Error("No stream URL or harvest poll URL available")

    let available = false
    for (let i = 0; i < 30; i++) {
      await new Promise(r => setTimeout(r, 500))
      const fullPollUrl = pollUrl.startsWith("http") ? pollUrl : `${EMBED_BASE}${pollUrl}`
      const sr = await fetch(fullPollUrl, {
        headers: { "User-Agent": UA, Referer: `${EMBED_BASE}/` }
      })
      if (!sr.ok) continue
      const st = await sr.json()
      if (st.available && st.master_url) {
        masterUrl = st.master_url as string
        available = true
        break
      }
    }
    if (!available) throw new Error("Stream harvest timed out after 15s — try again later")
  }

  const fullMasterUrl = masterUrl!.startsWith("http") ? masterUrl! : `${EMBED_BASE}${masterUrl!}`
  const mr = await fetch(fullMasterUrl, {
    headers: { "User-Agent": UA, Referer: `${EMBED_BASE}/` },
  })
  if (!mr.ok) throw new Error(`Master playlist returned ${mr.status}`)
  const masterText = await mr.text()

  const origin = new URL(fullMasterUrl).origin
  const variants: Variant[] = []
  const lines = masterText.split("\n")
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith("#EXT-X-STREAM-INF:")) {
      const bwMatch = lines[i].match(/BANDWIDTH=(\d+)/)
      const resMatch = lines[i].match(/RESOLUTION=(\d+x\d+)/)
      const rawUrl = lines[i + 1]?.trim()
      if (bwMatch && rawUrl) {
        const resolvedUrl = rawUrl.startsWith("http") ? rawUrl : new URL(rawUrl, fullMasterUrl).href
        variants.push({
          bandwidth: parseInt(bwMatch[1]),
          resolution: resMatch ? resMatch[1] : "unknown",
          url: resolvedUrl,
        })
      }
    }
  }

  if (variants.length === 0) throw new Error("No quality variants found")
  variants.sort((a, b) => b.bandwidth - a.bandwidth)
  const best = variants[0]
  const bestQuality = best.resolution !== "unknown" ? best.resolution : `${best.bandwidth}`

  return { variants, bestUrl: best.url, bestQuality }
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders })

  try {
    const { tmdb_id, type, season, episode } = await req.json()
    if (!tmdb_id || !type) {
      return new Response(JSON.stringify({ error: "Missing tmdb_id or type" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      })
    }

    const id = typeof tmdb_id === "string" ? parseInt(tmdb_id.replace(/\D/g, "")) : tmdb_id
    const mediaType = type === "tv" || type === "series" || type === "Series" ? "tv" : "movie"

    const result = await resolveApiPlayer(id, mediaType, season, episode)

    return new Response(JSON.stringify(result), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err)
    return new Response(JSON.stringify({ error: errMsg }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  }
})
