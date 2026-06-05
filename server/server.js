import express from 'express';
import cors from 'cors';
import WebTorrent from 'webtorrent';
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config();

// Initialize Supabase Admin Client
// Ensure you have SUPABASE_URL and SUPABASE_SERVICE_KEY in your .env
const supabaseUrl = process.env.SUPABASE_URL || 'https://ljmqbsmpfmzzhrilctgv.supabase.co';
const supabaseKey = process.env.SUPABASE_SERVICE_KEY || 'sb_publishable_T6YP3iD2z1ZmYjVrWvvWLA_Kmfkj8EH'; // Fallback to anon key if not provided
const supabaseAdmin = createClient(supabaseUrl, supabaseKey);

const app = express();
const PORT = 3001;

app.use(cors({ origin: '*' }));
app.use(express.json());

const client = new WebTorrent();
const activeTorrents = new Map(); // hash -> torrent object

// Health check
app.get('/', (req, res) => {
  res.json({ status: 'ok', active: activeTorrents.size });
});

// Stream endpoint
// GET /stream?hash=<infohash>&title=<encoded title>
app.get('/stream', (req, res) => {
  const { hash, title } = req.query;
  if (!hash) return res.status(400).json({ error: 'hash param required' });

  const magnetURI =
    `magnet:?xt=urn:btih:${hash}` +
    `&dn=${encodeURIComponent(title || '')}` +
    `&tr=udp://open.demonii.com:1337/announce` +
    `&tr=udp://tracker.openbittorrent.com:80` +
    `&tr=udp://tracker.coppersurfer.tk:6969` +
    `&tr=udp://glotorrents.pw:6969/announce` +
    `&tr=udp://tracker.opentrackr.org:1337/announce` +
    `&tr=udp://tracker.leechers-paradise.org:6969` +
    `&tr=udp://tracker.pirateparty.gr:6969/announce` +
    `&tr=wss://tracker.btorrent.xyz` +
    `&tr=wss://tracker.openwebtorrent.com`;

  const streamVideo = (torrent) => {
    // files is not ready until 'ready' event — guard against it
    if (!torrent.files || torrent.files.length === 0) {
      return res.status(503).json({ error: 'Torrent metadata not ready yet. Retry in a moment.' });
    }

    const videoExtensions = ['.mp4', '.mkv', '.avi', '.mov', '.webm'];
    const videoFiles = torrent.files.filter(f =>
      videoExtensions.some(ext => f.name.toLowerCase().endsWith(ext))
    );
    const videoFile = videoFiles.length > 0
      ? videoFiles.sort((a, b) => b.length - a.length)[0]
      : torrent.files.reduce((a, b) => b.length > a.length ? b : a);

    console.log(`▶ Streaming: ${videoFile.name}`);

    const fileSize = videoFile.length;
    const range = req.headers.range;

    if (range) {
      const [startStr, endStr] = range.replace(/bytes=/, '').split('-');
      const start = parseInt(startStr, 10);
      const end = endStr ? parseInt(endStr, 10) : Math.min(start + 5 * 1024 * 1024, fileSize - 1);
      const chunkSize = end - start + 1;

      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': 'video/mp4',
      });

      const stream = videoFile.createReadStream({ start, end });
      stream.on('error', err => { console.error('stream error:', err.message); });
      stream.pipe(res);
    } else {
      res.writeHead(200, {
        'Content-Length': fileSize,
        'Content-Type': 'video/mp4',
        'Accept-Ranges': 'bytes',
      });
      videoFile.createReadStream().pipe(res);
    }
  };

  // Reuse existing torrent if already added
  if (activeTorrents.has(hash)) {
    return streamVideo(activeTorrents.get(hash));
  }

  // Check if WebTorrent already has it
  const existing = client.torrents.find(t => t.infoHash === hash.toLowerCase());
  if (existing) {
    activeTorrents.set(hash, existing);
    return streamVideo(existing);
  }

  // Add new torrent
  console.log(`+ Adding torrent: ${hash}`);
  const torrent = client.add(magnetURI, { strategy: 'sequential' });

  torrent.on('ready', () => {
    console.log(`✓ Metadata ready: ${torrent.name}`);
    activeTorrents.set(hash, torrent);
    streamVideo(torrent);
  });

  torrent.on('error', err => {
    console.error('Torrent error:', err.message);
    if (!res.headersSent) res.status(500).json({ error: err.message });
  });
});

// Stats endpoint
app.get('/stats', (req, res) => {
  const { hash } = req.query;
  const torrent = activeTorrents.get(hash)
    || client.torrents.find(t => t.infoHash === hash?.toLowerCase());

  if (!torrent) return res.json({ status: 'not_found' });

  res.json({
    status: 'active',
    progress: Math.round(torrent.progress * 1000) / 10,
    downloadSpeed: torrent.downloadSpeed,
    numPeers: torrent.numPeers,
    downloaded: torrent.downloaded,
    name: torrent.name || '',
  });
});

// Remove torrent
app.delete('/torrent/:hash', async (req, res) => {
  const { hash } = req.params;
  const torrent = activeTorrents.get(hash)
    || client.torrents.find(t => t.infoHash === hash.toLowerCase());

  if (torrent) {
    try {
      await client.remove(torrent, { destroyStore: false });
      activeTorrents.delete(hash);
      res.json({ status: 'removed' });
    } catch(e) {
      res.json({ status: 'error', message: e.message });
    }
  } else {
    res.json({ status: 'not_found' });
  }
});

// ==========================================
// ADMIN DASHBOARD API
// ==========================================

// Get Dashboard Stats
app.get('/api/admin/stats', async (req, res) => {
  try {
    // 1. Total Users
    const { count: totalUsers } = await supabaseAdmin
      .from('profiles')
      .select('*', { count: 'exact', head: true });

    // 2. Total Watch Hours (Sum of watch_time_minutes / 60)
    const { data: watchData } = await supabaseAdmin
      .from('profiles')
      .select('watch_time_minutes');
    
    let totalWatchHours = 0;
    if (watchData) {
      const totalMins = watchData.reduce((acc, user) => acc + (user.watch_time_minutes || 0), 0);
      totalWatchHours = Math.round(totalMins / 60);
    }

    // 3. Active Streams (Online Users playing content)
    const activeStreams = activeTorrents.size;

    // 4. Recent Users
    const { data: recentUsers } = await supabaseAdmin
      .from('profiles')
      .select('*')
      .order('updated_at', { ascending: false })
      .limit(5);

    res.json({
      success: true,
      stats: {
        totalUsers: totalUsers || 0,
        totalWatchHours,
        activeStreams,
        downloads: 0 // Mock stat for now
      },
      recentUsers: recentUsers || []
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get All Users
app.get('/api/admin/users', async (req, res) => {
  try {
    const { data: users, error } = await supabaseAdmin
      .from('profiles')
      .select('id, first_name, last_name, avatar_url, updated_at, friend_code, watch_time_minutes, fcm_token, is_banned, is_premium, is_verified')
      .order('updated_at', { ascending: false });
    
    if (error) throw error;
    res.json({ success: true, users });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Ban/Unban User
app.post('/api/admin/users/:id/ban', async (req, res) => {
  const { id } = req.params;
  const { is_banned } = req.body;
  try {
    const { error } = await supabaseAdmin
      .from('profiles')
      .update({ is_banned })
      .eq('id', id);
    if (error) throw error;
    res.json({ success: true, message: `User ${is_banned ? 'banned' : 'unbanned'} successfully` });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Verify User
app.post('/api/admin/users/:id/verify', async (req, res) => {
  const { id } = req.params;
  const { is_verified } = req.body;
  try {
    const { error } = await supabaseAdmin
      .from('profiles')
      .update({ is_verified })
      .eq('id', id);
    if (error) throw error;
    res.json({ success: true, message: `User ${is_verified ? 'verified' : 'unverified'} successfully` });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Grant/Remove Premium
app.post('/api/admin/users/:id/premium', async (req, res) => {
  const { id } = req.params;
  const { is_premium } = req.body;
  try {
    const { error } = await supabaseAdmin
      .from('profiles')
      .update({ is_premium })
      .eq('id', id);
    if (error) throw error;
    res.json({ success: true, message: `Premium status updated` });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`\n🎬 BINGO Stream Server\n`);
  console.log(`   Local:   http://localhost:${PORT}`);
  console.log(`   Mobile:  http://192.168.1.6:${PORT}`);
  console.log(`\n   Stream:  http://192.168.1.6:${PORT}/stream?hash=HASH&title=TITLE\n`);
});
