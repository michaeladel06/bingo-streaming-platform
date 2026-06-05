import { serve } from "https://deno.land/std@0.168.0/http/server.ts"

const RD_API = "https://api.real-debrid.com/rest/1.0"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders })
  }

  try {
    const { action, token, params } = await req.json()

    if (!token) {
      return new Response(JSON.stringify({ error: "Missing Real-Debrid API token" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      })
    }

    let url = `${RD_API}/${action}`
    const fetchOptions = {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
    }

    if (action.startsWith("torrents/info/") || action.startsWith("torrents/instantAvailability/")) {
      fetchOptions.method = "GET"
      delete fetchOptions.headers["Content-Type"]
    }

    if (params) {
      fetchOptions.body = new URLSearchParams(params).toString()
    }

    const rdRes = await fetch(url, fetchOptions)
    const data = await rdRes.json()

    return new Response(JSON.stringify(data), {
      status: rdRes.ok ? 200 : rdRes.status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  }
})
