// @ts-nocheck
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.0";
// JWT generation for FCM HTTP v1 API
import { create } from "https://deno.land/x/djwt@v2.9.1/mod.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

async function getFcmAccessToken(serviceAccountJson: any) {
  const now = Math.floor(Date.now() / 1000);
  const jwt = await create(
    { alg: "RS256", typ: "JWT" },
    {
      iss: serviceAccountJson.client_email,
      sub: serviceAccountJson.client_email,
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
      scope: "https://www.googleapis.com/auth/firebase.messaging"
    },
    serviceAccountJson.private_key
  );

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${jwt}`
  });
  
  const data = await res.json();
  return data.access_token;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const payload = await req.json();
    const message = payload.record; // Webhook payload format
    
    if (!message || !message.receiver_id || !message.sender_id) {
      return new Response(JSON.stringify({ error: "Invalid payload" }), { status: 400 });
    }

    // 1. Get the receiver's FCM Token
    const { data: receiver } = await supabaseClient
      .from('profiles')
      .select('fcm_token')
      .eq('id', message.receiver_id)
      .single();

    if (!receiver || !receiver.fcm_token) {
      return new Response(JSON.stringify({ message: "No FCM token for user" }), { status: 200 });
    }

    // 2. Get the sender's name
    const { data: sender } = await supabaseClient
      .from('profiles')
      .select('first_name')
      .eq('id', message.sender_id)
      .single();

    const senderName = sender?.first_name || 'Someone';

    // 3. Send Push Notification via Firebase HTTP v1 API
    // We load the service account from an environment variable string
    const serviceAccountStr = Deno.env.get('FIREBASE_SERVICE_ACCOUNT');
    if (!serviceAccountStr) {
      return new Response(JSON.stringify({ error: "Missing FIREBASE_SERVICE_ACCOUNT" }), { status: 500 });
    }

    const serviceAccount = JSON.parse(serviceAccountStr);
    const accessToken = await getFcmAccessToken(serviceAccount);
    
    // The message body is deliberately obscured since it's encrypted in the database
    // The mobile app will open the chat room when tapped.
    const fcmPayload = {
      message: {
        token: receiver.fcm_token,
        notification: {
          title: `New message from ${senderName}`,
          body: "Tap to view encrypted message"
        },
        data: {
          senderId: String(message.sender_id),
          sender_id: String(message.sender_id)
        },
        android: {
          priority: 'high',
          notification: {
            icon: "ic_stat_notify",
            color: "#e50914",
            sound: "default",
            channel_id: "messages"
          }
        },
        apns: {
          payload: {
            aps: {
              'content-available': 1,
              sound: 'default'
            }
          }
        }
      }
    };

    const fcmRes = await fetch(`https://fcm.googleapis.com/v1/projects/${serviceAccount.project_id}/messages:send`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(fcmPayload)
    });

    const fcmData = await fcmRes.json();
    return new Response(JSON.stringify({ success: true, fcmResponse: fcmData }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (error: any) {
    console.error(error);
    return new Response(JSON.stringify({ error: error.message }), { status: 500, headers: corsHeaders });
  }
});
