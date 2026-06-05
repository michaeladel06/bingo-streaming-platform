import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Play, Bell, Plus, Check, Share as ShareIcon, X, Send, Bookmark, MessageCircle, Zap, Download, Languages } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { ScreenOrientation } from '@capacitor/screen-orientation';
import { StatusBar } from '@capacitor/status-bar';
import { App } from '@capacitor/app';
import { Share } from '@capacitor/share';
import { Preferences } from '@capacitor/preferences';
import { supabase } from '../supabaseClient';
import BingoLogo from '../components/BingoLogo';
import ImdbRating from '../components/ImdbRating';
import { preloadImage, persistentCache, useScrollRestore } from '../utils/performance';
import { downloadFromStream, getDownloadQualities } from '../utils/streamDownload';
import { encryptMessage } from '../utils/encryption';
import { useDownloadStore } from '../store/downloadStore';
import { watchHistory } from '../utils/watchHistory';
import { showInterstitialAd, VIDEO_AD_URL } from '../utils/admob';


const OS_API_KEY = 'uLAesniNzOVJdydKxXURsh63wqiOaoH1';
const VTT_PROXY = 'https://ljmqbsmpfmzzhrilctgv.supabase.co/functions/v1/get-subtitles/';

// Score a release name by quality tier
const scoreRelease = (name = '') => {
    const n = name.toUpperCase();
    if (/BLURAY|BLU-RAY|BDRIP|BDREMUX|UHD\.BLURAY/.test(n)) return 100;
    if (/REMUX/.test(n)) return 90;
    if (/WEB-DL|WEBDL|WEB\.DL/.test(n)) return 80;
    if (/WEBRIP|WEB-RIP|WEB\.RIP/.test(n)) return 70;
    if (/HDTV/.test(n)) return 60;
    if (/HDRIP|HD\.RIP/.test(n)) return 50;
    if (/DVDRIP|DVD/.test(n)) return 40;
    if (/HDCAM|CAM/.test(n)) return 10;
    return 30;
};

// Get quality label for release name
const getQualityLabel = (name = '', index) => {
    const n = name.toUpperCase();
    let type = '';
    if (/BLURAY|BLU-RAY|BDRIP|BDREMUX/.test(n)) type = 'BluRay';
    else if (/REMUX/.test(n)) type = 'Remux';
    else if (/WEB-DL|WEBDL/.test(n)) type = 'WEB-DL';
    else if (/WEBRIP/.test(n)) type = 'WEBRip';
    else if (/HDTV/.test(n)) type = 'HDTV';
    else if (/DVDRIP|DVD/.test(n)) type = 'DVD';
    else if (/CAM/.test(n)) type = 'CAM';
    else type = `Arabic ${index + 1}`;

    return `عربي - ${type}`;
};

// Fetch all Arabic subtitle options, auto-sorted best release quality first
const fetchArabicSubtitles = async (imdb_id, season, episode) => {
    if (!imdb_id) return [];
    try {
        const params = new URLSearchParams({
            languages: 'ar',
            order_by: 'download_count',
            order_direction: 'desc'
        });
        params.set('imdb_id', imdb_id.replace('tt', ''));
        if (season) params.set('season_number', String(season));
        if (episode) params.set('episode_number', String(episode));

        const res = await fetch(`https://api.opensubtitles.com/api/v1/subtitles?${params}`, {
            headers: { 'Api-Key': OS_API_KEY, 'User-Agent': 'BingoApp v1' }
        });
        if (!res.ok) return [];
        const data = await res.json();

        const scored = (data.data || []).slice(0, 20).map((item, i) => {
            const releaseName = item.attributes?.release || '';
            return {
                fileId: item.attributes?.files?.[0]?.file_id,
                label: getQualityLabel(releaseName, i),
                score: scoreRelease(releaseName)
            };
        }).filter(s => s.fileId);

        scored.sort((a, b) => b.score - a.score);
        return scored.slice(0, 5); // Load top 5 sources to player
    } catch (e) {
        return [];
    }
};

// Resolve a fileId to a VTT proxy URL via OpenSubtitles download endpoint
const resolveVttUrl = async (fileId) => {
    try {
        const dlRes = await fetch('https://api.opensubtitles.com/api/v1/download', {
            method: 'POST',
            headers: { 'Api-Key': OS_API_KEY, 'User-Agent': 'BingoApp v1', 'Content-Type': 'application/json' },
            body: JSON.stringify({ file_id: fileId })
        });
        if (!dlRes.ok) return null;
        const dlData = await dlRes.json();
        if (!dlData.link) return null;
        const b64 = btoa(dlData.link).replace(/=/g, '');
        return `${VTT_PROXY}${b64}.vtt`;
    } catch { return null; }
};

const getSubtitleUrls = async (imdbId, s, e) => {
    const opts = await fetchArabicSubtitles(imdbId, s, e);
    if (!opts || opts.length === 0) return { subFiles: '', subLabels: '' };
    const best = opts[0];
    const vtt = await resolveVttUrl(best.fileId);
    if (!vtt) return { subFiles: '', subLabels: '' };
    return {
        subFiles: encodeURIComponent(vtt),
        subLabels: encodeURIComponent(best.label)
    };
};

function WatchlistButton({ data, id }) {
    const [inList, setInList] = useState(false);
    const [userId, setUserId] = useState(null);
    const noteRef = useRef();
    const [canSave, setCanSave] = useState(false);
    const [showModal, setShowModal] = useState(false);
    const [isAnimating, setIsAnimating] = useState(false);

    useEffect(() => {
        const checkStatus = async () => {
            const { data } = await supabase.auth.getUser();
            const user = data?.user;
            if (!user) return;
            setUserId(user.id);

            const cleanId = id.replace(/^[smt]/, '');
            const { data: existing } = await supabase
                .from('watchlist')
                .select('*')
                .eq('user_id', user.id)
                .or(`content_id.eq.${id},content_id.eq.${cleanId}`)
                .maybeSingle();

            if (existing) setInList(true);
        };
        checkStatus();
    }, [id]);

    const handleAdd = async (overrideNote = null) => {
        const finalNote = overrideNote !== null ? overrideNote : (noteRef.current?.value || "");
        const cleanId = id.replace(/^[smt]/, '');

        await supabase.from('watchlist').insert({
            user_id: userId,
            content_id: cleanId,
            title: data.name || data.title,
            image: data.image || '',
            type: data.type === 'Series' ? 'tv' : 'movie',
            year: (data.premiered || data.year || '').toString().substring(0, 4),
            note: finalNote
        });
        // We set state optimistically in toggle(), but we ensure it's correct here too
        setInList(true);
        setShowModal(false);
        setCanSave(false);
        setIsAnimating(true);
        setTimeout(() => setIsAnimating(false), 400);
    };

    useEffect(() => {
        if (showModal && noteRef.current) {
            const checkContent = () => {
                const hasText = noteRef.current.value.length > 0;
                if (canSave !== hasText) setCanSave(hasText);
            };

            noteRef.current.addEventListener('input', checkContent);
            noteRef.current.addEventListener('compositionupdate', checkContent);
            noteRef.current.addEventListener('compositionend', checkContent);

            return () => {
                if (noteRef.current) {
                    noteRef.current.removeEventListener('input', checkContent);
                    noteRef.current.removeEventListener('compositionupdate', checkContent);
                    noteRef.current.removeEventListener('compositionend', checkContent);
                }
            };
        }
    }, [showModal, canSave]);

    useEffect(() => {
        if (showModal) {
            document.body.classList.add('modal-open');
        } else {
            document.body.classList.remove('modal-open');
        }
        return () => {
            document.body.classList.remove('modal-open');
        };
    }, [showModal]);

    const toggle = async () => {
        if (!userId) {
            alert("Please login first");
            return;
        }

        if (inList) {
            // Optimistic Remove
            setIsAnimating(true);
            setInList(false);
            setTimeout(() => setIsAnimating(false), 400);

            const cleanId = id.replace(/^[smt]/, '');
            await supabase.from('watchlist').delete()
                .eq('user_id', userId)
                .or(`content_id.eq.${id},content_id.eq.${cleanId}`);
        } else {
            setShowModal(true);
        }
    };

    return (
        <>
            <button className={`action-item-premium ${isAnimating ? 'watchlist-animate' : ''}`} onClick={toggle}>
                <div className="action-icon-circle">
                    {inList ? <Bookmark size={22} color="#e50914" fill="#e50914" /> : <Bookmark size={22} />}
                </div>
                <span>{inList ? 'In Watchlist' : 'Watchlist'}</span>
            </button>

            {showModal && createPortal(
                <div className="modal-overlay">
                    <div className="modal-content animate-modal">
                        <h2 className="modal-title">Write a Note</h2>
                        <textarea
                            ref={noteRef}
                            className="modal-input"
                            placeholder="Add a review or note (optional)..."
                            autoFocus
                            dir="auto"
                        />
                        <div className="modal-actions">
                            <button className="btn-modal btn-modal-cancel" onClick={() => handleAdd("")}>SKIP</button>
                            <button
                                className="btn-modal btn-modal-save"
                                onClick={() => handleAdd()}
                                disabled={!canSave}
                                style={{ opacity: !canSave ? 0.3 : 1 }}
                            >
                                SAVE
                            </button>
                        </div>
                    </div>
                </div>,
                document.getElementById('mobile-frame') || document.body
            )}
        </>
    );
}

function InAppSendModal({ data, id, onClose }) {
    const [friends, setFriends] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const fetchFriends = async () => {
            const { data, error } = await supabase.auth.getUser();
            const user = data?.user;
            if (!user) return;

            const { data: friendships } = await supabase
                .from('friendships')
                .select(`
                    id,
                    friend:friend_id (id, first_name, last_name, avatar_url),
                    requester:user_id (id, first_name, last_name, avatar_url)
                `)
                .eq('status', 'accepted')
                .or(`user_id.eq.${user.id},friend_id.eq.${user.id}`);

            const list = friendships?.map(f => f.friend.id === user.id ? f.requester : f.friend) || [];
            setFriends(list);
            setLoading(false);
        };
        fetchFriends();
    }, []);

    const handleSend = async (friendId) => {
        const { data: authData } = await supabase.auth.getUser();
        const user = authData?.user;
        if (!user) return;

        const sharePayload = JSON.stringify({
            id: id, // Keep prefix like 'tm550'
            title: data.title || data.name,
            image: data.image,
            type: data.type === 'Series' ? 'tv' : 'movie'
        });

        const encryptedShare = await encryptMessage(`BINGO_SHARE:${sharePayload}`, user.id, friendId);

        // 1. Insert into messages for Chat UI (Encrypted)
        await supabase.from('messages').insert({
            sender_id: user.id,
            receiver_id: friendId,
            content: encryptedShare,
            status: 'pending'
        });

        // 2. Insert into shares for Notifications (Unencrypted title for Edge Function)
        await supabase.from('shares').insert({
            sender_id: user.id,
            receiver_id: friendId,
            content_id: id.replace(/^[smt]/, ''),
            title: data.title || data.name,
            image: data.image,
            type: data.type === 'Series' ? 'tv' : 'movie'
        });

        alert("Sent to friend!");
        onClose();
    };

    return createPortal(
        <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} onTouchMove={(e) => e.stopPropagation()}>
            <div className="modal-content animate-modal" style={{ maxHeight: '70vh', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                    <h2 className="modal-title" style={{ margin: 0 }}>Send to Friend</h2>
                    <X onClick={onClose} style={{ cursor: 'pointer', color: '#71717a' }} />
                </div>

                <div style={{ flex: 1, overflowY: 'auto' }}>
                    {loading ? (
                        <div style={{ textAlign: 'center', padding: '20px' }} className="spinner-small"></div>
                    ) : friends.length === 0 ? (
                        <p style={{ textAlign: 'center', color: '#71717a', padding: '20px' }}>No friends found</p>
                    ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                            {friends.map(friend => (
                                <div key={friend.id} onClick={() => handleSend(friend.id)} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '12px', background: 'rgba(255,255,255,0.05)', borderRadius: '12px' }}>
                                    <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: '#333', overflow: 'hidden' }}>
                                        {friend.avatar_url && <img src={friend.avatar_url} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                                    </div>
                                    <span style={{ fontWeight: 600 }}>{friend.first_name}</span>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </div>,
        document.getElementById('mobile-frame') || document.body
    );
}

export default function Detail() {
    const navigate = useNavigate();
    const { id } = useParams();
    const [searchParams] = useSearchParams();
    const urlType = searchParams.get('type');
    const TMDB_TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJhdWQiOiIwMDA5ZmMwNzFkNjQ4ZjBiZGRhNDU4NzMwNzE4MTRiYiIsIm5iZiI6MTc3NTA3MTIxOS4wMSwic3ViIjoiNjljZDZmZjNlOGI0MGNiMTMyNmRmNDBhIiwic2NvcGVzIjpbImFwaV9yZWFkIl0sInZlcnNpb24iOjF9.RgX4r8PUdfh67RVaPvAnUxPGcDUDONCRDIeeuvx7m7A';
    const tmdbFetch = (url) => fetch(url, { headers: { Authorization: `Bearer ${TMDB_TOKEN}` } }).then(r => r.json());
    const [data, setData] = useState(null);
    const [isExtracting, setIsExtracting] = useState(false);

    const [seriesSeasons, setSeriesSeasons] = useState([]);
    const [iframeUrl, setIframeUrl] = useState(null);
    const [transitionState, setTransitionState] = useState('none');
    const [activeTab, setActiveTab] = useState('Cast');
    const [isExpanded, setIsExpanded] = useState(false);
    const [showSendModal, setShowSendModal] = useState(false);
    const [showSeriesPicker, setShowSeriesPicker] = useState(false);
    const [seriesEpisodes, setSeriesEpisodes] = useState([]);
    const [pickerSeason, setPickerSeason] = useState(1);
    const [pickerEpisode, setPickerEpisode] = useState(1);
    const [showTrailer, setShowTrailer] = useState(false);
    const [showPlayerControls, setShowPlayerControls] = useState(true);
    const iframeRef = useRef(null);
    const scrollRef = useRef(null);
    useScrollRestore(`detail_${id}`, scrollRef);
    const playerContainerRef = useRef(null);
    const playerControlsTimerRef = useRef(null);
    const [showComingSoon, setShowComingSoon] = useState(false);
    const [isFetchingSubs, setIsFetchingSubs] = useState(false);
    const [showServerPicker, setShowServerPicker] = useState(false);
    const [serverPickerData, setServerPickerData] = useState({ s: 1, e: 1 });
    const subtitleCacheRef = useRef([]); // Stores array of {fileId, label}
    const [currentUser, setCurrentUser] = useState(null);
    const [isPremium, setIsPremium] = useState(false);
    const [showAdPopup, setShowAdPopup] = useState(false);
    const [showPremiumDownloadPopup, setShowPremiumDownloadPopup] = useState(false);
    const [pendingPlayParams, setPendingPlayParams] = useState(null);
    const [adPlayingSimulated, setAdPlayingSimulated] = useState(false);
    const [adCountdown, setAdCountdown] = useState(5);
    const activeDownloads = useDownloadStore(state => state.activeDownloads);

    const startGlobalDownload = useDownloadStore(state => state.startDownload);
    const [localActiveDownloadId, setLocalActiveDownloadId] = useState(null);
    const rawProgress = localActiveDownloadId ? activeDownloads[localActiveDownloadId] : null;
    const downloadProgress = rawProgress ? {
        name: rawProgress.title,
        progress: rawProgress.progress,
        speed: rawProgress.speed,
        done: rawProgress.status === 'completed',
        error: rawProgress.status === 'failed'
    } : null;

    const [availableQualities, setAvailableQualities] = useState([]);
    const [showQualityModal, setShowQualityModal] = useState(false);
    const [pendingDownloadParams, setPendingDownloadParams] = useState(null);

    const startDownloadFlow = useCallback(async (variantUrl, qualityName = 'Auto', seasonNum = null, episodeNum = null) => {
        if (!data) return;
        const isTv = data.type === 'Series' || data.type === 'tv';
        const downloadId = isTv ? `${data.tmdb_id}_S${seasonNum}E${episodeNum}` : `${data.tmdb_id}`;
        setLocalActiveDownloadId(downloadId);
        
        startGlobalDownload(
            data.tmdb_id,
            data.type,
            data.title || data.name,
            seasonNum,
            episodeNum,
            variantUrl,
            {
                quality: qualityName,
                image: data.image,
                imdb_id: data.imdb_id
            }
        );
    }, [data, startGlobalDownload]);

    const handleDownload = useCallback(async () => {
        if (!data) return;
        if (!isPremium) {
            setShowPremiumDownloadPopup(true);
            return;
        }
        if (data.type === 'Series' || data.type === 'tv') {
            setShowSeriesPicker(true);
            return;
        }
        setLocalActiveDownloadId(`${data.tmdb_id}`);
        // Temporarily set a preparing state to give instant feedback
        try {
            const res = await getDownloadQualities(data.tmdb_id, data.type, null, null);
            if (res.variants && res.variants.length >= 1) {
                const seenRes = new Set();
                const uniqueVariants = res.variants.filter(v => {
                    const cleanRes = v.resolution || 'Auto';
                    if (seenRes.has(cleanRes)) return false;
                    seenRes.add(cleanRes);
                    return true;
                });
                setPendingDownloadParams(null);
                setAvailableQualities(uniqueVariants);
                setShowQualityModal(true);
                setLocalActiveDownloadId(null);
            } else {
                throw new Error('No qualities available');
            }
        } catch (e) {
            console.error('Failed to resolve qualities for download', e);
            alert(`Failed to load qualities: ${e.message}`);
        }
    }, [data, isPremium, startDownloadFlow]);

    const handleDownloadEpisode = useCallback(async (seasonNum, episodeNum) => {
        if (!data) return;
        if (!isPremium) {
            setShowPremiumDownloadPopup(true);
            return;
        }
        const downloadId = `${data.tmdb_id}_S${seasonNum}E${episodeNum}`;
        setLocalActiveDownloadId(downloadId);
        try {
            const res = await getDownloadQualities(data.tmdb_id, data.type, seasonNum, episodeNum);
            if (res.variants && res.variants.length >= 1) {
                const seenRes = new Set();
                const uniqueVariants = res.variants.filter(v => {
                    const cleanRes = v.resolution || 'Auto';
                    if (seenRes.has(cleanRes)) return false;
                    seenRes.add(cleanRes);
                    return true;
                });
                setPendingDownloadParams({ seasonNum, episodeNum });
                setAvailableQualities(uniqueVariants);
                setShowQualityModal(true);
            } else {
                throw new Error('No qualities available');
            }
        } catch (e) {
            console.error('Failed to resolve qualities for episode download', e);
            alert(`Failed to load qualities: ${e.message}`);
        }
    }, [data, isPremium, startDownloadFlow]);

    useEffect(() => {
        supabase.auth.getUser().then(({ data }) => {
            if (data?.user) {
                setCurrentUser(data.user);
                supabase.from('profiles').select('is_premium').eq('id', data.user.id).single().then(({ data: profile }) => {
                    setIsPremium(profile?.is_premium || false);
                });
            }
        });
    }, []);



    useEffect(() => {
        // 1. Check Cache
        const cacheKey = `detail_v2_${id}`;
        const cached = persistentCache.get(cacheKey);
        let needsFetch = true;

        if (cached && Date.now() - cached.timestamp < 1000 * 60 * 60 * 24) { // 24 hour cache for details
            setData(cached);
            needsFetch = false;
            // Preload backdrop even if cached
            preloadImage(cached.backdrop);
        } else {
            setData(null);
        }

        if (scrollRef.current) scrollRef.current.scrollTo(0, 0);

        if (!needsFetch) {
            // We still need to fetch seasons/episodes if it's a TV show and they weren't fully cached
            // or just to keep it simple, we skip the main fetch
            if (cached.type !== 'Series') return;
        }

        let isTV = id.startsWith('s') || id.startsWith('ts');
        let isMovie = id.startsWith('m') || id.startsWith('tm');

        if (urlType === 'tv' || urlType === 'series') {
            isTV = true;
            isMovie = false;
        } else if (urlType === 'movie') {
            isMovie = true;
            isTV = false;
        }

        if (!isTV && !isMovie && id) {
            isMovie = true;
        }

        const autoplay = searchParams.get('autoplay') === 'true';
        const urlS = searchParams.get('s') || 1;
        const urlE = searchParams.get('e') || 1;
        const urlImdb = searchParams.get('imdb');

        if (autoplay && urlImdb) {
            const cleanId = urlImdb?.replace(/^[a-zA-Z]+/, '');
            const embedUrl = isTV ? `https://vidlink.pro/tv/${cleanId}/${urlS}/${urlE}?autoplay=true` : `https://vidlink.pro/movie/${cleanId}?autoplay=true`;

            setTransitionState('opening');
            const el = document.documentElement;
            if (el.requestFullscreen) el.requestFullscreen().catch(() => { });
            else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();

            if (Capacitor.isNativePlatform()) {
                if (window.NativeControls) window.NativeControls.setImmersive(true);
                else StatusBar.hide().catch(() => { });
                ScreenOrientation.lock({ orientation: 'landscape' }).catch(() => { });
            }
            setTimeout(() => {
                setIframeUrl(embedUrl);
                setTransitionState('playing');
            }, 100); // Faster jump
        }

        if (isTV) {
            (async () => {
                const cleanId = id.replace(/^[a-zA-Z]+/, '');
                try {
                    const tmdbData = await tmdbFetch(`https://api.themoviedb.org/3/tv/${cleanId}?append_to_response=credits,videos,recommendations,external_ids`);

                    const cast = (tmdbData.credits?.cast || []).slice(0, 15).map(c => ({
                        name: c.name,
                        role: c.character,
                        image: c.profile_path ? `https://image.tmdb.org/t/p/w200${c.profile_path}` : 'https://images.unsplash.com/photo-1510915228340-29c85a43dcfe?q=80&w=200&h=200&fit=crop'
                    }));

                    const recommendations = (tmdbData.recommendations?.results || []).slice(0, 10).map(r => ({
                        id: 'ts' + r.id,
                        title: r.name,
                        year: r.first_air_date ? r.first_air_date.substring(0, 4) : 'N/A',
                        image: r.poster_path ? `https://image.tmdb.org/t/p/w500${r.poster_path}` : '',
                        genre: 'TV Series'
                    })).filter(r => r.image);

                    const trailer = (tmdbData.videos?.results || []).find(v => v.type === 'Trailer' && v.site === 'YouTube')?.key || null;

                    const seriesData = {
                        type: 'Series',
                        title: tmdbData.name,
                        year: tmdbData.first_air_date ? tmdbData.first_air_date.substring(0, 4) : 'N/A',
                        rating: tmdbData.vote_average || 0,
                        duration: (tmdbData.episode_run_time && tmdbData.episode_run_time.length > 0) ? `${tmdbData.episode_run_time[0]}M/EP` : 'N/A',
                        image: tmdbData.poster_path ? `https://image.tmdb.org/t/p/w500${tmdbData.poster_path}` : '',
                        backdrop: tmdbData.backdrop_path ? `https://image.tmdb.org/t/p/original${tmdbData.backdrop_path}` : '',
                        summary: tmdbData.overview ? `<p>${tmdbData.overview}</p>` : '<p>No synopsis available.</p>',
                        genres: (tmdbData.genres || []).map(g => g.name),
                        imdb_id: tmdbData.external_ids?.imdb_id || '',
                        tmdb_id: tmdbData.id,
                        cast: cast,
                        recommendations: recommendations,
                        trailer: trailer
                    };

                    setData(seriesData);
                    persistentCache.set(`detail_v2_${id}`, seriesData);
                    // Pre-fetch all Arabic subtitle metadata
                    setIsFetchingSubs(true);
                    fetchArabicSubtitles(seriesData.imdb_id, urlS || 1, urlE || 1).then(opts => {
                        subtitleCacheRef.current = opts;
                        setIsFetchingSubs(false);
                    });

                    const seasons = (tmdbData.seasons || []).filter(s => s.season_number > 0).map(s => ({
                        number: s.season_number,
                        name: s.name,
                        episodeOrder: s.episode_count
                    }));
                    setSeriesSeasons(seasons);

                    // Fetch all episodes in parallel
                    const allEpisodesRaw = await Promise.all(
                        seasons.map(s => tmdbFetch(`https://api.themoviedb.org/3/tv/${cleanId}/season/${s.number}`))
                    );

                    let episodes = [];
                    allEpisodesRaw.forEach(seasonRes => {
                        if (seasonRes.episodes) {
                            seasonRes.episodes.forEach(ep => {
                                episodes.push({
                                    season: ep.season_number,
                                    number: ep.episode_number,
                                    name: ep.name,
                                    image: ep.still_path ? { medium: `https://image.tmdb.org/t/p/w500${ep.still_path}` } : null
                                });
                            });
                        }
                    });
                    setSeriesEpisodes(episodes);
                    setActiveTab('Cast');

                    if (autoplay) {
                        setTimeout(async () => {
                            await saveToWatchHistory(seriesData, urlS, urlE);
                            let embedUrl = `https://vidlink.pro/tv/${seriesData.tmdb_id}/${urlS}/${urlE}?autoplay=true`;
                            const subs = await getSubtitleUrls(seriesData.imdb_id, urlS, urlE);
                            if (subs.subFiles) {
                                embedUrl += `&sub_file=${subs.subFiles}&sub_label=${subs.subLabels}`;
                            }
                            setTransitionState('opening');
                            const el = document.documentElement;
                            if (el.requestFullscreen) el.requestFullscreen().catch(() => { });
                            else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();

                            if (Capacitor.isNativePlatform()) {
                                if (window.NativeControls) window.NativeControls.setImmersive(true);
                                else StatusBar.hide().catch(() => { });
                                ScreenOrientation.lock({ orientation: 'landscape' }).catch(() => { });
                            }
                            setTimeout(() => {
                                setIframeUrl(embedUrl);
                                setTransitionState('playing');
                            }, 800);
                        }, 500);
                    }
                } catch (err) {
                    console.error('TV Fetch error:', err);
                }
            })();
        } else if (isMovie) {
            (async () => {
                const cleanId = id.replace(/^[a-zA-Z]+/, '');
                try {
                    const tmdbData = await tmdbFetch(`https://api.themoviedb.org/3/movie/${cleanId}?append_to_response=credits,videos,recommendations`);

                    const formatRuntime = (mins) => {
                        if (!mins) return 'N/A';
                        const hrs = Math.floor(mins / 60);
                        const m = mins % 60;
                        return hrs > 0 ? `${hrs}H ${m}M` : `${m}M`;
                    };

                    const cast = (tmdbData.credits?.cast || []).slice(0, 15).map(c => ({
                        name: c.name,
                        role: c.character,
                        image: c.profile_path ? `https://image.tmdb.org/t/p/w200${c.profile_path}` : 'https://images.unsplash.com/photo-1510915228340-29c85a43dcfe?q=80&w=200&h=200&fit=crop'
                    }));

                    const recommendations = (tmdbData.recommendations?.results || []).slice(0, 10).map(r => ({
                        id: 'tm' + r.id,
                        title: r.title,
                        year: r.release_date ? r.release_date.substring(0, 4) : 'N/A',
                        image: r.poster_path ? `https://image.tmdb.org/t/p/w500${r.poster_path}` : '',
                        genre: 'Movie'
                    })).filter(r => r.image);

                    const trailer = (tmdbData.videos?.results || []).find(v => v.type === 'Trailer' && v.site === 'YouTube')?.key || null;

                    const movieData = {
                        type: 'Movie',
                        title: tmdbData.title,
                        year: tmdbData.release_date ? tmdbData.release_date.substring(0, 4) : 'N/A',
                        rating: tmdbData.vote_average || 0,
                        duration: formatRuntime(tmdbData.runtime),
                        image: tmdbData.poster_path ? `https://image.tmdb.org/t/p/w500${tmdbData.poster_path}` : '',
                        backdrop: tmdbData.backdrop_path ? `https://image.tmdb.org/t/p/original${tmdbData.backdrop_path}` : '',
                        summary: tmdbData.overview ? `<p>${tmdbData.overview}</p>` : '<p>No synopsis available.</p>',
                        genres: (tmdbData.genres || []).map(g => g.name),
                        imdb_id: tmdbData.imdb_id || '',
                        tmdb_id: tmdbData.id,
                        cast: cast,
                        recommendations: recommendations,
                        trailer: trailer
                    };

                    setData(movieData);
                    persistentCache.set(`detail_v2_${id}`, movieData);
                    // Pre-fetch all Arabic subtitle metadata
                    setIsFetchingSubs(true);
                    fetchArabicSubtitles(movieData.imdb_id, null, null).then(opts => {
                        subtitleCacheRef.current = opts;
                        setIsFetchingSubs(false);
                    });

                    if (autoplay) {
                        setTimeout(async () => {
                            await saveToWatchHistory(movieData, null, null);
                            let embedUrl = `https://vidlink.pro/movie/${movieData.tmdb_id}?autoplay=true`;
                            const subs = await getSubtitleUrls(movieData.imdb_id, null, null);
                            if (subs.subFiles) {
                                embedUrl += `&sub_file=${subs.subFiles}&sub_label=${subs.subLabels}`;
                            }
                            setTransitionState('opening');
                            const el = document.documentElement;
                            if (el.requestFullscreen) el.requestFullscreen().catch(() => { });
                            else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();

                            if (Capacitor.isNativePlatform()) {
                                if (window.NativeControls) window.NativeControls.setImmersive(true);
                                else StatusBar.hide().catch(() => { });
                                ScreenOrientation.lock({ orientation: 'landscape' }).catch(() => { });
                            }
                            setTimeout(() => {
                                setIframeUrl(embedUrl);
                                setTransitionState('playing');
                            }, 800);
                        }, 500);
                    }
                } catch (e) {
                    console.error('Movie fetch error', e);
                }
            })();
        }
    }, [id, urlType]);



    const handleClosePlayer = () => {
        if (playerControlsTimerRef.current) clearTimeout(playerControlsTimerRef.current);
        setTransitionState('closing');
        document.body.classList.remove('no-scroll');

        if (Capacitor.isNativePlatform()) {
            ScreenOrientation.lock({ orientation: 'portrait' }).catch(() => { });
            setTimeout(() => {
                if (window.NativeControls) window.NativeControls.setImmersive(false);
                else StatusBar.show().catch(() => { });
                const exitFS = document.exitFullscreen || document.webkitExitFullscreen || document.mozCancelFullScreen;
                if (exitFS) exitFS.call(document).catch(() => { });
            }, 300);
        }
        setTimeout(() => {
            setIframeUrl(null);
            setTransitionState('none');
            setShowPlayerControls(true);
        }, 400);
    };

    const startPlayerControlsTimer = () => {
        if (showPlayerSubPicker) return; // Don't hide if subtitle menu is open

        if (showPlayerControls) {
            setShowPlayerControls(false);
            if (playerControlsTimerRef.current) clearTimeout(playerControlsTimerRef.current);
        } else {
            setShowPlayerControls(true);
            if (playerControlsTimerRef.current) clearTimeout(playerControlsTimerRef.current);
            playerControlsTimerRef.current = setTimeout(() => {
                if (!showPlayerSubPicker) setShowPlayerControls(false);
            }, 4000);
        }
    };

    useEffect(() => {
        if (iframeUrl) {
            if (playerControlsTimerRef.current) clearTimeout(playerControlsTimerRef.current);
            playerControlsTimerRef.current = setTimeout(() => setShowPlayerControls(false), 4000);
        }
    }, [iframeUrl]);

    useEffect(() => {
        if (!Capacitor.isNativePlatform()) return;
        const handler = App.addListener('backButton', ({ canGoBack }) => {
            if (iframeUrl || transitionState !== 'none') {
                handleClosePlayer();
            } else if (canGoBack) {
                window.history.back();
            } else {
                App.exitApp();
            }
        });
        return () => { handler.then(h => h.remove()); };
    }, [iframeUrl, transitionState]);

    const handlePlay = async () => {
        if (!data) return;
        if (data.type === 'Series') {
            setShowSeriesPicker(true);
            return;
        }
        setServerPickerData({ s: 1, e: 1 });
        setShowServerPicker(true);
    };

    const saveToWatchHistory = async (movieOrSeriesData, s = null, e = null) => {
        try {
            const { value: privacyPrefs } = await Preferences.get({ key: 'bingo_privacy_prefs' });
            const prefs = privacyPrefs ? JSON.parse(privacyPrefs) : { saveWatchHistory: true };
            if (prefs.saveWatchHistory !== false) {
                const isSeries = movieOrSeriesData.type === 'Series' || urlType === 'tv' || urlType === 'series';
                await watchHistory.add({
                    id: isSeries ? `${movieOrSeriesData.tmdb_id}_S${s || 1}E${e || 1}` : `${movieOrSeriesData.tmdb_id}`,
                    type: isSeries ? 'tv' : 'movie',
                    tmdb_id: movieOrSeriesData.tmdb_id,
                    title: movieOrSeriesData.title,
                    image: movieOrSeriesData.image,
                    season: isSeries ? (s || 1) : null,
                    episode: isSeries ? (e || 1) : null
                });
            }
        } catch (historyErr) {
            console.warn('[Detail] Failed to save watch history:', historyErr);
        }
    };

    const startPlay = async (s = 1, e = 1, server = 'vidlink') => {
        if (!data) return;

        if (!isPremium) {
            setPendingPlayParams({ s, e, server });
            setShowAdPopup(true);
            return;
        }

        await proceedWithPlayback(s, e, server);
    };

    const handleAdModalWatch = () => {
        if (!pendingPlayParams) return;
        setAdPlayingSimulated(true);

        showInterstitialAd((success) => {
            setAdPlayingSimulated(false);
            setShowAdPopup(false);
            if (pendingPlayParams) {
                proceedWithPlayback(pendingPlayParams.s, pendingPlayParams.e, pendingPlayParams.server);
                setPendingPlayParams(null);
            }
        });
    };

    const proceedWithPlayback = async (s = 1, e = 1, server = 'vidlink') => {
        if (!data) return;
        await saveToWatchHistory(data, s, e);

        // Correctly detect if it's a series to append season/episode
        const isSeries = urlType === 'tv' || urlType === 'series' || data.type === 'Series';
        const type = isSeries ? 'tv' : 'movie';


        const actualId = data.tmdb_id;
        let embedUrl;
        if (server === 'vidsrc') {
            const baseUrl = 'https://vidsrc.me/embed';
            embedUrl = isSeries ? `${baseUrl}/tv/${actualId}/${s}/${e}?autoplay=true` : `${baseUrl}/movie/${actualId}?autoplay=true`;
        } else if (server === 'vidnest') {
            embedUrl = isSeries
                ? `https://vidnest.fun/tv/${actualId}/${s}/${e}`
                : `https://vidnest.fun/movie/${actualId}`;
        } else {
            // vidpro (vidlink)
            const baseUrl = 'https://vidlink.pro';
            embedUrl = isSeries ? `${baseUrl}/tv/${actualId}/${s}/${e}?autoplay=true` : `${baseUrl}/movie/${actualId}?autoplay=true`;
        }

        // Wait for subtitles if they are still fetching (up to 3 seconds)
        if (isFetchingSubs && subtitleCacheRef.current.length === 0) {
            let waitCount = 0;
            while (isFetchingSubs && waitCount < 30) {
                await new Promise(r => setTimeout(r, 100));
                waitCount++;
            }
        }

        // Subtitle logic: Fully Automatic Top-Rated Loading
        let subFile = '';
        let subLabel = '';

        const subs = subtitleCacheRef.current || [];
        if (subs.length > 0) {
            const best = subs[0]; // Already sorted by score in fetchArabicSubtitles
            const vttUrl = await resolveVttUrl(best.fileId);
            if (vttUrl) {
                subFile = encodeURIComponent(vttUrl);
                subLabel = encodeURIComponent(best.label);
            }
        }

        if (subFile) {
            embedUrl += `&sub_file=${subFile}&sub_label=${subLabel}&sub_default=true`;
        }

        // Save to Continue Watching (Local Storage)
        const continueWatching = JSON.parse(localStorage.getItem('bingo_continue_watching') || '[]');
        const newItem = {
            id: id,
            imdb_id: data.imdb_id,
            title: data.title,
            image: data.image,
            backdrop: data.backdrop,
            type: data.type,
            season: s,
            episode: e,
            server: server,
            timestamp: new Date().getTime()
        };
        const filtered = continueWatching.filter(i => i.id !== id);
        localStorage.setItem('bingo_continue_watching', JSON.stringify([newItem, ...filtered].slice(0, 10)));

        setTransitionState('opening');
        setShowPlayerControls(true);
        document.body.classList.add('no-scroll');

        const el = document.documentElement;
        if (el.requestFullscreen) el.requestFullscreen().catch(() => { });
        else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();

        if (Capacitor.isNativePlatform()) {
            if (window.NativeControls) window.NativeControls.setImmersive(true);
            else StatusBar.hide().catch(() => { });
            ScreenOrientation.lock({ orientation: 'landscape' }).catch(() => { });
        }
        setTimeout(() => {
            setIframeUrl(embedUrl);
            setTransitionState('playing');
            if (playerControlsTimerRef.current) clearTimeout(playerControlsTimerRef.current);
            playerControlsTimerRef.current = setTimeout(() => setShowPlayerControls(false), 4000);

            // Ad-blocking focus protection
            const handleBlur = () => {
                // If the player is active and we lose focus, it's likely an ad popup
                // We attempt to reclaim focus to discourage the popup from staying in front
                setTimeout(() => window.focus(), 100);
            };
            window.addEventListener('blur', handleBlur);
            return () => window.removeEventListener('blur', handleBlur);
            }, 700);
    };

    // AUTOMATIC WATCH TIME TRACKER
    const secondsWatchedRef = useRef(0);

    useEffect(() => {
        if (transitionState !== 'playing') return;

        const interval = setInterval(async () => {
            secondsWatchedRef.current += 1;

            if (secondsWatchedRef.current >= 60) {
                secondsWatchedRef.current -= 60;

                try {
                    const { data, error } = await supabase.auth.getUser();
                    const user = data?.user;
                    if (!user) return;

                    const { data: profile } = await supabase
                        .from('profiles')
                        .select('watch_time_minutes')
                        .eq('id', user.id)
                        .single();

                    if (profile) {
                        const newTime = (profile.watch_time_minutes || 0) + 1;
                        await supabase
                            .from('profiles')
                            .update({ watch_time_minutes: newTime })
                            .eq('id', user.id);

                        // Update local cache so profile page is instantly updated
                        const cacheKey = `profile_data_${user.id}`;
                        const cached = persistentCache.get(cacheKey);
                        if (cached && cached.profile) {
                            cached.profile.watch_time_minutes = newTime;
                            persistentCache.set(cacheKey, cached);
                        }
                    }
                } catch (err) {
                    console.error("Watch time tracking error", err);
                }
            }
        }, 1000); // 1 second

        return () => clearInterval(interval);
    }, [transitionState]);

    useEffect(() => {
        if (iframeUrl || showSendModal || showSeriesPicker || showServerPicker) {
            document.body.classList.add('modal-open');
        } else {
            document.body.classList.remove('modal-open');
        }
        return () => {
            document.body.classList.remove('modal-open');
        };
    }, [iframeUrl, showSendModal, showSeriesPicker, showServerPicker]);

    if (searchParams.get('autoplay') === 'true' && (transitionState === 'opening' || !data)) {
        return (
            <div className="screen animate-fade-slide" style={{ background: '#000', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '20px' }}>
                <BingoLogo size={40} fontSize={28} />
                <div className="spinner-small" style={{ width: '30px', height: '30px' }}></div>
                <p style={{ color: '#71717a', fontSize: '14px', letterSpacing: '1px' }}>STARTING PLAYER...</p>
            </div>
        );
    }

    if (!data) return (
        <div className="screen animate-fade-slide detail-page" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <BingoLogo size={36} fontSize={24} style={{ justifyContent: 'center' }} />
        </div>
    );

    return (
        <div className="screen animate-fade-slide detail-page" ref={scrollRef}>
            <button className="premium-back-btn" onClick={() => navigate(-1)}>
                <ArrowLeft size={24} />
            </button>

            <div className="detail-hero">
                <img
                    src={data.backdrop}
                    alt="Backdrop"
                    className="detail-bg"
                    onError={(e) => {
                        if (data.fallbackBackdrop && e.target.src !== data.fallbackBackdrop) {
                            e.target.src = data.fallbackBackdrop;
                        }
                    }}
                />
                <div className="detail-gradient-bottom"></div>

                <div className="detail-hero-content">
                    <h1 className="detail-title-premium" style={{ marginBottom: '8px' }}>{data.title}</h1>
                    <div className="detail-sub-info">
                        <span>{data.year} • {data.genres[0] || 'Action'} / {data.genres[1] || 'Adventure'} • {data.type === 'Series' ? (seriesSeasons.length + ' Season' + (seriesSeasons.length !== 1 ? 's' : '')) : data.duration}</span>
                        <span style={{ margin: '0 8px', opacity: 0.5 }}>•</span>
                        <div className="info-badges">
                            <ImdbRating
                                title={data.title}
                                year={data.year === 'N/A' ? null : data.year}
                                type={data.type}
                                fallback={data.rating}
                                className="imdb-rating-val"
                                withBadge={true}
                            />
                        </div>
                    </div>

                    <div style={{ display: 'flex', gap: '12px', width: '100%' }}>
                        <button className="btn-play-full" style={{ flex: 1 }} onClick={handlePlay}>
                            <Play size={20} fill="white" /> {data.type === 'Series' ? 'Play Series' : 'Play Film'}
                        </button>
                        {data.trailer && (
                            <button className="btn-play-full" style={{ flex: 1, background: 'rgba(255,255,255,0.1)', color: '#fff' }} onClick={() => setShowTrailer(true)}>
                                <Play size={20} /> Trailer
                            </button>
                        )}
                    </div>
                </div>
            </div>

            <div style={{ padding: '0 24px' }}>
                <div className="synopsis-area">
                    <div
                        dangerouslySetInnerHTML={{
                            __html: (data.summary.replace(/<[^>]*>/g, '').length > 120 && !isExpanded)
                                ? (data.summary.replace(/<[^>]*>/g, '').substring(0, 120) + '...')
                                : data.summary
                        }}
                        style={{ display: 'inline' }}
                    ></div>
                    {data.summary.replace(/<[^>]*>/g, '').length > 120 && (
                        <span
                            className="synopsis-more"
                            style={{ marginLeft: '6px', color: '#fff', fontWeight: 600, cursor: 'pointer' }}
                            onClick={() => setIsExpanded(!isExpanded)}
                        >
                            {isExpanded ? 'Read less' : 'Read more'}
                        </span>
                    )}
                </div>

                <div className="action-row-premium">
                    <WatchlistButton data={data} id={id} />
                    <button className="action-item-premium" onClick={() => setShowSendModal(true)}>
                        <div className="action-icon-circle">
                            <MessageCircle size={22} />
                        </div>
                        <span>Send</span>
                    </button>
                    <button className="action-item-premium" onClick={handleDownload} disabled={downloadProgress && !downloadProgress.done}>
                        <div className="action-icon-circle">
                            <Download size={22} />
                        </div>
                        <span>{downloadProgress ? (downloadProgress.done ? 'Downloaded' : `${downloadProgress.progress}%`) : 'Download'}</span>
                    </button>
                    <button className="action-item-premium" onClick={async () => {
                        const { SITE_URL } = await import('../constants');
                        const shareUrl = `${SITE_URL}/detail/${id}`;
                        await Share.share({
                            title: data.title,
                            text: `Watch ${data.title} on Bingo!`,
                            url: shareUrl,
                            dialogTitle: 'Share with friends',
                        });
                    }}>
                        <div className="action-icon-circle">
                            <ShareIcon size={22} />
                        </div>
                        <span>Share</span>
                    </button>
                </div>

                {showSendModal && (
                    <InAppSendModal data={data} id={id} onClose={() => setShowSendModal(false)} />
                )}

                <h3 className="section-label-premium" style={{ paddingLeft: 0, marginTop: '30px', marginBottom: '16px' }}>CAST</h3>
                <div className="cast-row-premium" style={{ display: 'flex', overflowX: 'auto', gap: '16px', paddingBottom: '16px', scrollbarWidth: 'none', minHeight: '140px' }}>
                    {data.cast?.map((person, idx) => (
                        <div className="cast-card-premium" key={idx} style={{ flexShrink: 0, width: '80px', textAlign: 'center' }}>
                            <div className="cast-thumb-premium" style={{ width: '80px', height: '80px', borderRadius: '50%', overflow: 'hidden', marginBottom: '8px', border: '2px solid rgba(255,255,255,0.05)' }}>
                                <img src={person.image} alt={person.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            </div>
                            <div className="cast-name-premium" style={{ fontSize: '11px', fontWeight: 600, color: '#fff', lineHeight: '1.2' }}>{person.name}</div>
                            <div style={{ fontSize: '9px', color: '#71717a', marginTop: '2px', lineHeight: '1.1' }}>{person.role}</div>
                        </div>
                    ))}
                </div>

                {data.recommendations && data.recommendations.length > 0 && (
                    <section className="mlt-section">
                        <h3 className="section-label-premium" style={{ paddingLeft: 0, marginTop: '40px' }}>MORE LIKE THIS</h3>
                        <div className="mlt-scroll">
                            {data.recommendations.map(rec => (
                                <div className="mlt-card" key={rec.id} onClick={() => navigate(`/detail/${rec.id}`)}>
                                    <div className="mlt-img-wrap">
                                        <img src={rec.image} alt={rec.title} />
                                        <div className="mlt-gradient">
                                            <Play fill="white" size={24} />
                                        </div>
                                    </div>
                                    <h4 className="mlt-title">{rec.title}</h4>
                                    <p className="mlt-sub">{rec.year} • {rec.genre}</p>
                                </div>
                            ))}
                        </div>
                    </section>
                )}
            </div>

            {showTrailer && data.trailer && createPortal(
                <div className="modal-overlay" style={{ background: 'rgba(0,0,0,0.9)', backdropFilter: 'blur(10px)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px' }} onClick={() => setShowTrailer(false)}>
                    <div className="modal-content animate-fade-slide" style={{ width: '100%', maxWidth: '800px', background: 'transparent', border: 'none', padding: 0, boxShadow: 'none' }} onClick={(e) => e.stopPropagation()}>
                        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '16px' }}>
                            <button onClick={() => setShowTrailer(false)} style={{ background: 'rgba(255,255,255,0.1)', border: 'none', borderRadius: '50%', width: '40px', height: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', cursor: 'pointer' }}>
                                <X size={24} />
                            </button>
                        </div>
                        <div style={{ position: 'relative', paddingTop: '56.25%', background: '#000', borderRadius: '16px', overflow: 'hidden', boxShadow: '0 20px 40px rgba(0,0,0,0.5)' }}>
                            <iframe
                                src={`https://www.youtube.com/embed/${data.trailer}?autoplay=1&rel=0`}
                                style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', border: 'none' }}
                                allow="autoplay; encrypted-media"
                                allowFullScreen
                            ></iframe>
                        </div>
                    </div>
                </div>,
                document.getElementById('mobile-frame') || document.body
            )}

            {showSeriesPicker && createPortal(
                <div className="modal-overlay" style={{ alignItems: 'flex-end', padding: 0 }}>
                    <div className="modal-content animate-fade-up" style={{
                        width: '100%',
                        maxWidth: 'none',
                        height: '85vh',
                        borderRadius: '32px 32px 0 0',
                        background: 'linear-gradient(to bottom, #1c1b1b, #000)',
                        padding: '24px 0 0',
                        border: '1px solid rgba(255,255,255,0.05)',
                        display: 'flex',
                        flexDirection: 'column'
                    }}>
                        {/* Drawer Handle */}
                        <div style={{ width: '40px', height: '4px', background: 'rgba(255,255,255,0.1)', borderRadius: '2px', margin: '0 auto 20px' }}></div>

                        <div style={{ padding: '0 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
                            <div>
                                <h3 className="modal-title" style={{ textAlign: 'left', fontSize: '22px', marginBottom: '4px' }}>Choose Episode</h3>
                                <p style={{ color: '#71717a', fontSize: '13px', margin: 0 }}>Season {pickerSeason} • {seriesEpisodes.filter(e => e.season === pickerSeason).length} Episodes</p>
                            </div>
                            <button
                                onClick={() => { setShowSeriesPicker(false); }}
                                style={{ background: 'rgba(255,255,255,0.05)', border: 'none', borderRadius: '50%', width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff' }}
                            >
                                <X size={20} />
                            </button>
                        </div>

                        {/* Season Selector */}
                        <div style={{ display: 'flex', gap: '12px', marginBottom: '24px', overflowX: 'auto', padding: '0 24px 8px', scrollbarWidth: 'none' }}>
                            {seriesSeasons.map(s => (
                                <button
                                    key={s.number}
                                    onClick={() => { setPickerSeason(s.number); setPickerEpisode(1); }}
                                    style={{
                                        padding: '10px 24px',
                                        borderRadius: '16px',
                                        background: pickerSeason === s.number ? '#e50914' : 'rgba(255,255,255,0.05)',
                                        color: '#fff',
                                        border: 'none',
                                        fontWeight: 800,
                                        fontSize: '14px',
                                        whiteSpace: 'nowrap',
                                        transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                                        boxShadow: pickerSeason === s.number ? '0 8px 16px rgba(229, 9, 20, 0.3)' : 'none'
                                    }}
                                >
                                    SEASON {s.number}
                                </button>
                            ))}
                        </div>

                        {/* Episodes List */}
                        <div style={{ flex: 1, overflowY: 'auto', padding: '0 24px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
                            {seriesEpisodes.filter(ep => ep.season === pickerSeason).map(ep => (
                                <div
                                    key={ep.id}
                                    onClick={() => {
                                        const s = pickerSeason;
                                        const e = ep.number;
                                        setShowSeriesPicker(false);
                                        setServerPickerData({ s, e });
                                        setShowServerPicker(true);
                                    }}
                                    style={{
                                        display: 'flex',
                                        gap: '16px',
                                        padding: '12px',
                                        borderRadius: '20px',
                                        background: 'rgba(255,255,255,0.03)',
                                        border: '1px solid rgba(255,255,255,0.05)',
                                        transition: 'all 0.2s',
                                        cursor: 'pointer',
                                        alignItems: 'center'
                                    }}
                                >
                                    <div style={{ position: 'relative', width: '120px', aspectRatio: '16/9', borderRadius: '12px', overflow: 'hidden', background: '#111', flexShrink: 0 }}>
                                        <img src={ep.image?.medium || data.image} alt={ep.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.2)' }}>
                                            <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: 'rgba(255,255,255,0.2)', backdropFilter: 'blur(10px)', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid rgba(255,255,255,0.3)' }}>
                                                <Play size={14} fill="white" style={{ marginLeft: '2px' }} />
                                            </div>
                                        </div>
                                    </div>
                                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', minWidth: 0 }}>
                                        <h4 style={{ color: '#fff', fontSize: '15px', fontWeight: 700, margin: '0 0 4px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ep.number}. {ep.name}</h4>
                                        <p style={{ color: '#71717a', fontSize: '12px', margin: 0 }}>{ep.runtime || '45'}m • Episode {ep.number}</p>
                                    </div>
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setShowSeriesPicker(false);
                                            handleDownloadEpisode(pickerSeason, ep.number);
                                        }}
                                        style={{
                                            background: 'rgba(255,255,255,0.05)',
                                                border: 'none',
                                                borderRadius: '12px',
                                                width: '40px',
                                                height: '40px',
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                color: '#fff',
                                                flexShrink: 0
                                            }}
                                        >
                                            <Download size={18} />
                                        </button>
                                </div>
                            ))}
                            <div style={{ paddingBottom: '40px' }}></div>
                        </div>
            </div>
        </div>,
        document.getElementById('mobile-frame') || document.body
    )}

            {downloadProgress && !downloadProgress.done && !downloadProgress.error && createPortal(
                <div style={{ position: 'fixed', bottom: '100px', left: '24px', right: '24px', zIndex: 100001, background: '#1c1b1b', borderRadius: '20px', padding: '20px', border: '1px solid rgba(255,255,255,0.1)', boxShadow: '0 20px 60px rgba(0,0,0,0.8)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '12px' }}>
                        <Download size={20} color="#e50914" />
                        <div style={{ flex: 1 }}>
                            <div style={{ fontWeight: 700, fontSize: '13px', color: '#fff' }}>{downloadProgress.name}</div>
                            <div style={{ fontSize: '11px', color: '#71717a' }}>{downloadProgress.speed}</div>
                        </div>
                        <span style={{ fontSize: '13px', fontWeight: 700, color: '#fff' }}>{downloadProgress.progress}%</span>
                    </div>
                    <div style={{ width: '100%', height: '4px', background: 'rgba(255,255,255,0.1)', borderRadius: '2px', overflow: 'hidden' }}>
                        <div style={{ width: `${downloadProgress.progress}%`, height: '100%', background: '#e50914', borderRadius: '2px', transition: 'width 0.3s ease' }} />
                    </div>
                </div>,
                document.getElementById('mobile-frame') || document.body
            )}

            {downloadProgress?.done && createPortal(
                <div style={{ position: 'fixed', bottom: '100px', left: '24px', right: '24px', zIndex: 100001, background: '#1c1b1b', borderRadius: '20px', padding: '20px', border: '1px solid rgba(34,197,94,0.3)', boxShadow: '0 20px 60px rgba(0,0,0,0.8)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                            <circle cx="12" cy="12" r="12" fill="#22c55e"/>
                            <path d="M7 12.5l3.5 3.5 6.5-7" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/>
                        </svg>
                        <div style={{ flex: 1 }}>
                            <div style={{ fontWeight: 700, fontSize: '13px', color: '#fff' }}>Download Complete</div>
                            <div style={{ fontSize: '11px', color: '#22c55e' }}>File saved to device</div>
                        </div>
                    </div>
                </div>,
                document.getElementById('mobile-frame') || document.body
            )}

            {downloadProgress?.error && createPortal(
                <div style={{ position: 'fixed', bottom: '100px', left: '24px', right: '24px', zIndex: 100001, background: '#1c1b1b', borderRadius: '20px', padding: '20px', border: '1px solid rgba(239,68,68,0.3)', boxShadow: '0 20px 60px rgba(0,0,0,0.8)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <X size={24} color="#ef4444" />
                        <div style={{ flex: 1 }}>
                            <div style={{ fontWeight: 700, fontSize: '13px', color: '#fff' }}>Download Failed</div>
                            <div style={{ fontSize: '11px', color: '#ef4444' }}>{downloadProgress.speed}</div>
                        </div>
                    </div>
                </div>,
                document.getElementById('mobile-frame') || document.body
            )}

            {showQualityModal && createPortal(
                <div className="modal-overlay" style={{ alignItems: 'flex-end', padding: 0 }}>
                    <div className="modal-content animate-fade-up" style={{
                        width: '100%',
                        maxWidth: 'none',
                        borderRadius: '32px 32px 0 0',
                        background: 'linear-gradient(to bottom, #1c1b1b, #000)',
                        padding: '24px 0 40px',
                        border: '1px solid rgba(255,255,255,0.05)',
                        display: 'flex',
                        flexDirection: 'column'
                    }}>
                        <div style={{ width: '40px', height: '4px', background: 'rgba(255,255,255,0.1)', borderRadius: '2px', margin: '0 auto 20px' }}></div>

                        <div style={{ padding: '0 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
                            <div>
                                <h3 className="modal-title" style={{ textAlign: 'left', fontSize: '22px', marginBottom: '4px' }}>Select Download Quality</h3>
                                <p style={{ color: '#71717a', fontSize: '13px', margin: 0 }}>Choose a resolution to start downloading offline</p>
                            </div>
                            <button
                                onClick={() => setShowQualityModal(false)}
                                style={{ background: 'rgba(255,255,255,0.05)', border: 'none', borderRadius: '50%', width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff' }}
                            >
                                <X size={20} />
                            </button>
                        </div>

                        <div style={{ padding: '0 24px', display: 'flex', flexDirection: 'column', gap: '12px', overflowY: 'auto', maxHeight: '50vh' }}>
                            {availableQualities.map((q, idx) => (
                                <button
                                    key={idx}
                                    onClick={() => {
                                        setShowQualityModal(false);
                                        if (pendingDownloadParams) {
                                            startDownloadFlow(
                                                q.url,
                                                q.resolution || 'Auto',
                                                pendingDownloadParams.seasonNum,
                                                pendingDownloadParams.episodeNum
                                            );
                                            setPendingDownloadParams(null);
                                        } else {
                                            startDownloadFlow(q.url, q.resolution || 'Auto');
                                        }
                                    }}
                                    style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        padding: '18px 24px',
                                        borderRadius: '20px',
                                        background: 'rgba(255,255,255,0.03)',
                                        border: '1px solid rgba(255,255,255,0.05)',
                                        color: '#fff',
                                        cursor: 'pointer',
                                        fontSize: '15px',
                                        fontWeight: 700,
                                        textAlign: 'left',
                                        transition: 'all 0.2s'
                                    }}
                                >
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                                        <div style={{ width: '48px', height: '48px', borderRadius: '16px', background: 'rgba(229, 9, 20, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#e50914' }}>
                                            <Download size={20} />
                                        </div>
                                        <div>
                                            <div style={{ fontSize: '16px', fontWeight: 800 }}>{q.resolution || 'Auto / Best Quality'}</div>
                                            {q.bandwidth && <div style={{ fontSize: '12px', color: '#71717a', fontWeight: 500, marginTop: '2px' }}>Bandwidth: {(q.bandwidth / 1000000).toFixed(2)} Mbps</div>}
                                        </div>
                                    </div>
                                    <span style={{ color: '#e50914', fontSize: '13px', fontWeight: 800 }}>Download</span>
                                </button>
                            ))}
                        </div>
                    </div>
                </div>,
                document.getElementById('mobile-frame') || document.body
            )}

            {showServerPicker && createPortal(
                <div className="modal-overlay" style={{ alignItems: 'flex-end', padding: 0 }}>
                    <div className="modal-content animate-fade-up" style={{
                        width: '100%',
                        maxWidth: 'none',
                        borderRadius: '32px 32px 0 0',
                        background: 'linear-gradient(to bottom, #1c1b1b, #000)',
                        padding: '24px 0 40px',
                        border: '1px solid rgba(255,255,255,0.05)',
                        display: 'flex',
                        flexDirection: 'column'
                    }}>
                        <div style={{ width: '40px', height: '4px', background: 'rgba(255,255,255,0.1)', borderRadius: '2px', margin: '0 auto 20px' }}></div>

                        <div style={{ padding: '0 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
                            <div>
                                <h3 className="modal-title" style={{ textAlign: 'left', fontSize: '22px', marginBottom: '4px' }}>Select Server</h3>
                                <p style={{ color: '#71717a', fontSize: '13px', margin: 0 }}>Choose a source to start playback</p>
                            </div>
                            <button
                                onClick={() => setShowServerPicker(false)}
                                style={{ background: 'rgba(255,255,255,0.05)', border: 'none', borderRadius: '50%', width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff' }}
                            >
                                <X size={20} />
                            </button>
                        </div>

                        <div style={{ padding: '0 24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>

                            {/* Server 1: VidSrc */}
                            <button
                                onClick={() => { setShowServerPicker(false); startPlay(serverPickerData.s, serverPickerData.e, 'vidsrc'); }}
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    padding: '20px 24px',
                                    borderRadius: '20px',
                                    background: 'rgba(229,9,20,0.08)',
                                    border: '1px solid rgba(229,9,20,0.25)',
                                    color: '#fff',
                                    cursor: 'pointer',
                                    textAlign: 'left'
                                }}
                            >
                                <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                                    <div style={{ width: '40px', height: '40px', borderRadius: '12px', background: '#e50914', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                        <Zap size={20} fill="white" />
                                    </div>
                                    <div>
                                        <div style={{ fontWeight: 700, fontSize: '16px' }}>Server 1 — VidSrc</div>
                                        <div style={{ fontSize: '12px', color: '#71717a' }}>Ultra fast · Multi-source</div>
                                    </div>
                                </div>
                                <Play size={20} fill="white" />
                            </button>

                            {/* Server 2: VidNest */}
                            <button
                                onClick={() => { setShowServerPicker(false); startPlay(serverPickerData.s, serverPickerData.e, 'vidnest'); }}
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    padding: '20px 24px',
                                    borderRadius: '20px',
                                    background: 'rgba(139,92,246,0.08)',
                                    border: '1px solid rgba(139,92,246,0.25)',
                                    color: '#fff',
                                    cursor: 'pointer',
                                    textAlign: 'left'
                                }}
                            >
                                <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                                    <div style={{ width: '40px', height: '40px', borderRadius: '12px', background: 'linear-gradient(135deg,#8b5cf6,#6d28d9)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                        <Zap size={20} fill="white" />
                                    </div>
                                    <div>
                                        <div style={{ fontWeight: 700, fontSize: '16px' }}>Server 2 — VidNest</div>
                                        <div style={{ fontSize: '12px', color: '#71717a' }}>115K+ movies · Ad-free player</div>
                                    </div>
                                </div>
                                <Play size={20} fill="white" />
                            </button>

                            {/* Server 3: VidPro */}
                            <button
                                onClick={() => { setShowServerPicker(false); startPlay(serverPickerData.s, serverPickerData.e, 'vidpro'); }}
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    padding: '20px 24px',
                                    borderRadius: '20px',
                                    background: 'rgba(16,185,129,0.08)',
                                    border: '1px solid rgba(16,185,129,0.25)',
                                    color: '#fff',
                                    cursor: 'pointer',
                                    textAlign: 'left'
                                }}
                            >
                                <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                                    <div style={{ width: '40px', height: '40px', borderRadius: '12px', background: 'linear-gradient(135deg,#10b981,#059669)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                        <Zap size={20} fill="white" />
                                    </div>
                                    <div>
                                        <div style={{ fontWeight: 700, fontSize: '16px' }}>Server 3 — VidPro</div>
                                        <div style={{ fontSize: '12px', color: '#71717a' }}>High quality · Stable streams</div>
                                    </div>
                                </div>
                                <Play size={20} fill="white" />
                            </button>

                        </div>
                    </div>
                </div>,
                document.getElementById('mobile-frame') || document.body
            )}

            {(iframeUrl || transitionState === 'opening' || transitionState === 'closing') && createPortal(
                <div
                    ref={playerContainerRef}
                    className={transitionState === 'closing' ? 'animate-player-close' : 'animate-player-in'}
                    style={{
                        position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 1000000,
                        background: '#000', display: 'flex', flexDirection: 'column',
                        alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
                    }}
                >
                    {/* Loading state shown before iframe is ready */}
                    {transitionState === 'opening' && !iframeUrl && (
                        <div style={{
                            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '20px',
                        }}>
                            <BingoLogo size={38} fontSize={26} />
                            <div style={{
                                width: '36px', height: '36px', borderRadius: '50%',
                                border: '3px solid rgba(255,255,255,0.1)',
                                borderTop: '3px solid #e50914',
                                animation: 'spin 0.9s linear infinite'
                            }} />
                            <p style={{ color: '#555', fontSize: '12px', letterSpacing: '2px', fontFamily: 'Outfit,sans-serif' }}>STARTING PLAYER</p>
                        </div>
                    )}
                    {iframeUrl && (
                        <iframe
                            key={iframeUrl}
                            ref={iframeRef}
                            src={iframeUrl}
                            allowFullScreen
                            allow="autoplay; fullscreen; picture-in-picture"
                            referrerPolicy="no-referrer"
                            scrolling="no"
                            style={{
                                position: 'absolute', inset: 0,
                                width: '100%', height: '100%',
                                border: 'none', background: '#000',
                                overflow: 'hidden', display: 'block',
                                zIndex: 1000000
                            }}
                            title="Video Player"
                            onClick={startPlayerControlsTimer}
                        />
                    )}
                </div>,
                document.getElementById('mobile-frame') || document.body
            )}
            {showAdPopup && createPortal(
                <div className="modal-overlay" style={{
                    background: 'rgba(0,0,0,0.85)',
                    zIndex: 1000000,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '24px'
                }}>
                    <div className="modal-content animate-modal" style={{
                        width: '100%',
                        maxWidth: '400px',
                        background: 'linear-gradient(135deg, #1f1f2e, #0f0f15)',
                        borderRadius: '24px',
                        padding: '28px',
                        border: '1px solid rgba(255,215,0,0.15)',
                        textAlign: 'center',
                        boxShadow: '0 20px 40px rgba(0,0,0,0.5)'
                    }}>
                        {adPlayingSimulated ? (
                            <div style={{ padding: '20px 0' }}>
                                <div style={{
                                    width: '64px', height: '64px', borderRadius: '50%',
                                    background: 'rgba(229,9,20,0.15)',
                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                    margin: '0 auto 20px',
                                    animation: 'pulse 1.5s infinite'
                                }}>
                                    <Zap size={28} color="#e50914" fill="#e50914" />
                                </div>
                                <h3 style={{ fontSize: '20px', color: '#fff', fontWeight: 800, marginBottom: '8px' }}>Loading Ad...</h3>
                                <p style={{ color: '#71717a', fontSize: '14px' }}>Please wait while the ad loads</p>
                            </div>
                        ) : (
                            <>
                                <div style={{
                                    width: '64px', height: '64px', borderRadius: '20px',
                                    background: 'linear-gradient(135deg, #e50914, #ff5555)',
                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                    margin: '0 auto 20px',
                                    boxShadow: '0 8px 16px rgba(229,9,20,0.2)'
                                }}>
                                    <Zap size={28} color="white" fill="white" />
                                </div>
                                <h3 style={{ fontSize: '22px', marginBottom: '8px', color: '#fff', fontWeight: 800 }}>Support Bingo Free!</h3>
                                <p style={{ color: '#aaa', fontSize: '14px', marginBottom: '24px', lineHeight: '1.5' }}>
                                    Watch a quick sponsor video to instantly unlock <strong style={{ color: '#fff' }}>{data?.title}</strong>, or go premium to enjoy ad-free viewing.
                                </p>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                                    <button
                                        onClick={handleAdModalWatch}
                                        style={{
                                            padding: '16px', borderRadius: '16px',
                                            background: 'linear-gradient(135deg, #e50914, #b00710)',
                                            color: 'white', border: 'none', fontWeight: 800,
                                            fontSize: '15px', cursor: 'pointer',
                                            boxShadow: '0 8px 16px rgba(229,9,20,0.3)'
                                        }}
                                    >
                                        Watch Sponsor Ad
                                    </button>
                                    <button
                                        onClick={() => { setShowAdPopup(false); navigate('/profile'); }}
                                        style={{
                                            padding: '16px', borderRadius: '16px',
                                            background: 'rgba(255,215,0,0.1)',
                                            color: '#ffd700',
                                            border: '1px solid rgba(255,215,0,0.3)',
                                            fontWeight: 800, fontSize: '15px', cursor: 'pointer'
                                        }}
                                    >
                                        ⭐ Go Premium (Ad-Free)
                                    </button>
                                    <button
                                        onClick={() => { setShowAdPopup(false); setPendingPlayParams(null); }}
                                        style={{ background: 'transparent', color: '#71717a', border: 'none', fontSize: '13px', fontWeight: 600, marginTop: '8px', cursor: 'pointer' }}
                                    >
                                        Cancel
                                    </button>
                                </div>
                            </>
                        )}
                    </div>
                </div>,
                document.getElementById('mobile-frame') || document.body
            )}

            {showPremiumDownloadPopup && createPortal(
                <div className="modal-overlay" style={{ background: 'rgba(0,0,0,0.85)', zIndex: 1000000, display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'absolute', inset: 0, padding: '24px', backdropFilter: 'blur(10px)' }}>
                    <div className="modal-content" style={{ background: '#18181b', borderRadius: '30px', padding: '32px 24px', width: '100%', maxWidth: '340px', textAlign: 'center', border: '1px solid rgba(255,255,255,0.08)', boxShadow: '0 20px 40px rgba(0,0,0,0.5)', boxSizing: 'border-box' }}>
                        <div style={{
                            width: '64px',
                            height: '64px',
                            borderRadius: '20px',
                            background: 'linear-gradient(135deg, #ffd700, #ff8c00)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            margin: '0 auto 20px',
                            boxShadow: '0 8px 16px rgba(255, 215, 0, 0.2)'
                        }}>
                            <Zap size={28} color="black" fill="black" />
                        </div>
                        <h3 className="modal-title" style={{ fontSize: '22px', marginBottom: '8px', color: '#fff', fontWeight: 800 }}>Premium Feature</h3>
                        <p style={{ color: '#aaa', fontSize: '14px', marginBottom: '24px', lineHeight: '1.5' }}>
                            Downloads are exclusive to premium members. Upgrade to premium to watch offline anytime, anywhere without ads!
                        </p>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                            <button
                                onClick={() => {
                                    setShowPremiumDownloadPopup(false);
                                    navigate('/profile');
                                }}
                                style={{
                                    padding: '16px',
                                    borderRadius: '16px',
                                    background: 'linear-gradient(135deg, #ffd700, #ff8c00)',
                                    color: '#000',
                                    border: 'none',
                                    fontWeight: 800,
                                    fontSize: '15px',
                                    cursor: 'pointer',
                                    boxShadow: '0 8px 16px rgba(255, 215, 0, 0.3)',
                                    transition: 'all 0.2s'
                                }}
                            >
                                ⭐ Go Premium (Ad-Free)
                            </button>
                            <button
                                onClick={() => { setShowPremiumDownloadPopup(false); }}
                                style={{
                                    background: 'transparent',
                                    color: '#71717a',
                                    border: 'none',
                                    fontSize: '13px',
                                    fontWeight: 600,
                                    marginTop: '8px',
                                    cursor: 'pointer'
                                }}
                            >
                                Cancel
                            </button>
                        </div>
                    </div>
                </div>,
                document.getElementById('mobile-frame') || document.body
            )}
        </div>
    );
}
