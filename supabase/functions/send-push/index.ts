// @ts-ignore: Deno environment
import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
// @ts-ignore: Deno environment
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.7.1'
// @ts-ignore: Deno environment
import { JWT } from "https://esm.sh/google-auth-library@8.7.0"

let FIREBASE_SERVICE_ACCOUNT: any = {}
try {
  // @ts-ignore: Deno environment
  const envValue = Deno.env.get('FIREBASE_SERVICE_ACCOUNT')
  if (envValue) {
    FIREBASE_SERVICE_ACCOUNT = JSON.parse(envValue)
  }
} catch (e) {
  console.error('CRITICAL: FIREBASE_SERVICE_ACCOUNT environment variable is not valid JSON!')
}

const getAccessToken = async () => {
  if (!FIREBASE_SERVICE_ACCOUNT.client_email || !FIREBASE_SERVICE_ACCOUNT.private_key) {
    throw new Error('FCM Credentials missing: check FIREBASE_SERVICE_ACCOUNT env var')
  }
  const client = new JWT(
    FIREBASE_SERVICE_ACCOUNT.client_email,
    undefined,
    FIREBASE_SERVICE_ACCOUNT.private_key.replace(/\\n/g, '\n'),
    ['https://www.googleapis.com/auth/firebase.messaging']
  )
  const tokens = await client.authorize()
  return tokens.access_token
}

serve(async (req: Request) => {
  // 0. Handle GET for testing
  if (req.method === 'GET') {
    return new Response(JSON.stringify({ 
      message: 'Edge Function is online', 
      has_fcm_config: !!FIREBASE_SERVICE_ACCOUNT.project_id,
      project_id: FIREBASE_SERVICE_ACCOUNT.project_id || 'NOT_SET'
    }), { status: 200 })
  }

  try {
    const { record, table } = await req.json()
    // @ts-ignore: Deno environment
    const supabase = createClient(
      // @ts-ignore: Deno environment
      Deno.env.get('SUPABASE_URL') ?? '',
      // @ts-ignore: Deno environment
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    // 1. Find the receiver's FCM token
    const receiverId = record.receiver_id
    const { data: profile } = await supabase
      .from('profiles')
      .select('fcm_token, first_name')
      .eq('id', receiverId)
      .single()

    if (!profile?.fcm_token) {
      return new Response(JSON.stringify({ message: 'No FCM token found' }), { status: 200 })
    }

    // 2. Get sender info
    const { data: sender } = await supabase
      .from('profiles')
      .select('first_name')
      .eq('id', record.sender_id)
      .single()

    const senderName = sender?.first_name || 'A friend'
    const title = `New message from ${senderName}`
    
    let body = 'Sent you a message'
    if (table === 'shares') {
      body = `Shared ${record.title || 'a movie'} with you`
    }

    // 3. Send to FCM
    const accessToken = await getAccessToken()
    const fcmUrl = `https://fcm.googleapis.com/v1/projects/${FIREBASE_SERVICE_ACCOUNT.project_id}/messages:send`

    const fcmResponse = await fetch(fcmUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        message: {
          token: profile.fcm_token,
          notification: { title, body },
          android: {
            priority: 'high',
            notification: {
              sound: 'default',
              channel_id: 'messages',
              icon: 'ic_stat_notify',
              color: '#e50914'
            }
          },
          apns: {
            payload: {
              aps: {
                'content-available': 1,
                sound: 'default'
              }
            }
          },
          data: {
            sender_id: String(record.sender_id),
            senderId: String(record.sender_id),
            type: String(table)
          }
        }
      })
    })

    const result = await fcmResponse.json()
    console.log('FCM Result:', JSON.stringify(result))
    
    if (!fcmResponse.ok) {
      console.error('FCM Error:', JSON.stringify(result))
      return new Response(JSON.stringify({ error: 'FCM failure', details: result }), { status: fcmResponse.status })
    }

    return new Response(JSON.stringify({ success: true, result }), { status: 200 })

  } catch (error: any) {
    console.error('Edge Function Error:', error.message)
    return new Response(JSON.stringify({ error: error.message }), { status: 500 })
  }
})
