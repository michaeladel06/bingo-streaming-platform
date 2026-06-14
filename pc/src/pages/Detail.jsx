import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Play, Star, StarHalf, Bell, Download, Plus, Check, Share as ShareIcon, X, Send, Heart, MessageCircle, Zap, Languages, ChevronRight, ChevronLeft, Maximize, RotateCw, Minus } from 'lucide-react';
import { supabase } from '../supabaseClient';
import BingoLogo from '../components/BingoLogo';
import ImdbRating from '../components/ImdbRating';
import { preloadImage, persistentCache, useScrollRestore } from '../utils/performance';
import { encryptMessage } from '../utils/encryption';

const isElectron = navigator.userAgent.toLowerCase().includes('electron');
const ipcRenderer = isElectron ? window.require('electron').ipcRenderer : null;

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
            return () => {
                if (noteRef.current) {
                    noteRef.current.removeEventListener('input', checkContent);
                }
            };
        }
    }, [showModal, canSave]);

    const toggle = async () => {
        if (!userId) {
            alert("Please login first");
            return;
        }

        if (inList) {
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
                    {inList ? <Heart size={22} color="#e50914" fill="#e50914" /> : <Heart size={22} />}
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
                document.body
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
            id: id,
            title: data.title || data.name,
            image: data.image,
            type: data.type === 'Series' ? 'tv' : 'movie'
        });

        const encryptedShare = await encryptMessage(`BINGO_SHARE:${sharePayload}`, user.id, friendId);

        await supabase.from('messages').insert({
            sender_id: user.id,
            receiver_id: friendId,
            content: encryptedShare,
            status: 'pending'
        });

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
        <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
            <div className="modal-content animate-modal" style={{ maxHeight: '70vh', overflow: 'hidden', display: 'flex', flexDirection: 'column', maxWidth: '400px' }}>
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
                                <div key={friend.id} onClick={() => handleSend(friend.id)} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '12px', background: 'rgba(255,255,255,0.05)', borderRadius: '12px', cursor: 'pointer' }} className="friend-item-hover">
                                    <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: '#333', overflow: 'hidden' }}>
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
        document.body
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
    const [showQualityPicker, setShowQualityPicker] = useState(false);
    const [selectedSeason, setSelectedSeason] = useState(1);
    const [selectedEpisode, setSelectedEpisode] = useState(1);
    const [seriesSeasons, setSeriesSeasons] = useState([]);
    const [iframeUrl, setIframeUrl] = useState(null);
    const [transitionState, setTransitionState] = useState('none');
    const [isExpanded, setIsExpanded] = useState(false);
    const [showSendModal, setShowSendModal] = useState(false);
    const [showSeriesPicker, setShowSeriesPicker] = useState(false);
    const [seriesEpisodes, setSeriesEpisodes] = useState([]);
    const [pickerSeason, setPickerSeason] = useState(1);
    const [showTrailer, setShowTrailer] = useState(false);
    const [showPlayerControls, setShowPlayerControls] = useState(true);
    const iframeRef = useRef(null);
    const scrollRef = useRef(null);
    useScrollRestore(`detail_${id}`, scrollRef);
    const playerContainerRef = useRef(null);
    const playerControlsTimerRef = useRef(null);
    const [isFetchingSubs, setIsFetchingSubs] = useState(false);
    const [showServerPicker, setShowServerPicker] = useState(false);
    const [serverPickerData, setServerPickerData] = useState({ s: 1, e: 1 });
    const subtitleCacheRef = useRef([]);
    const [isFullscreen, setIsFullscreen] = useState(false);

    useEffect(() => {
        if (!isElectron) return;
        
        const handleStateChange = (event, state) => {
            if (state === 'fullscreen-enter') setIsFullscreen(true);
            if (state === 'fullscreen-exit') setIsFullscreen(false);
        };
        
        ipcRenderer.on('window-state-change', handleStateChange);
        return () => ipcRenderer.removeListener('window-state-change', handleStateChange);
    }, []);

    useEffect(() => {
        if (!data) return;
        const LIGHT_IDS = ['tm157336', 'ts1396', '157336', '1396'];
        const cleanId = id.replace(/^[a-zA-Z]+/, '');
        if (LIGHT_IDS.includes(id) || LIGHT_IDS.includes(cleanId)) {
            document.body.classList.add('hero-is-light');
        } else {
            document.body.classList.remove('hero-is-light');
        }
        return () => document.body.classList.remove('hero-is-light');
    }, [data, id]);

    useEffect(() => {
        const cacheKey = `detail_v2_${id}`;
        const cached = persistentCache.get(cacheKey);
        let needsFetch = true;

        if (cached && Date.now() - cached.timestamp < 1000 * 60 * 60 * 24) {
            setData(cached);
            needsFetch = false;
            preloadImage(cached.backdrop);
        } else {
            setData(null);
        }

        if (scrollRef.current) scrollRef.current.scrollTo(0, 0);

        let isTV = id.startsWith('s') || id.startsWith('ts');
        let isMovie = id.startsWith('m') || id.startsWith('tm');

        if (urlType === 'tv' || urlType === 'series') {
            isTV = true;
            isMovie = false;
        } else if (urlType === 'movie') {
            isMovie = true;
            isTV = false;
        }

        const autoplay = searchParams.get('autoplay') === 'true';
        const urlS = searchParams.get('s') || 1;
        const urlE = searchParams.get('e') || 1;
        const urlImdb = searchParams.get('imdb');

        if (autoplay && urlImdb) {
            const cleanId = urlImdb?.replace(/^[a-zA-Z]+/, '');
            const embedUrl = isTV ? `https://vidlink.pro/tv/${cleanId}/${urlS}/${urlE}?autoplay=true` : `https://vidlink.pro/movie/${cleanId}?autoplay=true`;
            setTransitionState('opening');
            setTimeout(() => {
                setIframeUrl(embedUrl);
                setTransitionState('playing');
            }, 100);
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

                    const recommendations = (tmdbData.recommendations?.results || []).slice(0, 12).map(r => ({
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

                    const recommendations = (tmdbData.recommendations?.results || []).slice(0, 12).map(r => ({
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
                    
                    setIsFetchingSubs(true);
                    fetchArabicSubtitles(movieData.imdb_id, null, null).then(opts => {
                        subtitleCacheRef.current = opts;
                        setIsFetchingSubs(false);
                    });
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
        
        if (isElectron) {
            ipcRenderer.send('window-set-fullscreen', false);
        } else {
            const exitFS = document.exitFullscreen || document.webkitExitFullscreen || document.mozCancelFullScreen;
            if (exitFS) exitFS.call(document).catch(() => { });
        }

        setTimeout(() => {
            setIframeUrl(null);
            setTransitionState('none');
            setShowPlayerControls(true);
        }, 400);
    };

    const startPlayerControlsTimer = () => {
        if (showPlayerControls) {
            setShowPlayerControls(false);
            if (playerControlsTimerRef.current) clearTimeout(playerControlsTimerRef.current);
        } else {
            setShowPlayerControls(true);
            if (playerControlsTimerRef.current) clearTimeout(playerControlsTimerRef.current);
            playerControlsTimerRef.current = setTimeout(() => {
                setShowPlayerControls(false);
            }, 4000);
        }
    };

    useEffect(() => {
        if (iframeUrl) {
            if (playerControlsTimerRef.current) clearTimeout(playerControlsTimerRef.current);
            playerControlsTimerRef.current = setTimeout(() => setShowPlayerControls(false), 4000);
        }
    }, [iframeUrl]);

    const handlePlay = async () => {
        if (!data) return;
        if (data.type === 'Series') {
            setShowSeriesPicker(true);
            return;
        }
        setServerPickerData({ s: 1, e: 1 });
        setShowServerPicker(true);
    };

    const startPlay = async (s = 1, e = 1, server = 'vidlink') => {
        if (!data) return;

        const isSeries = urlType === 'tv' || urlType === 'series' || data.type === 'Series';
        const actualId = data.tmdb_id;
        const baseUrl = server === 'vidsrc' ? 'https://vidsrc-embed.ru/embed' : 'https://vidlink.pro';
        let embedUrl = isSeries ? `${baseUrl}/tv/${actualId}/${s}/${e}?autoplay=true` : `${baseUrl}/movie/${actualId}?autoplay=true`;

        if (isFetchingSubs && subtitleCacheRef.current.length === 0) {
            let waitCount = 0;
            while (isFetchingSubs && waitCount < 30) {
                await new Promise(r => setTimeout(r, 100));
                waitCount++;
            }
        }

        let subFile = '';
        let subLabel = '';

        const subs = subtitleCacheRef.current || [];
        if (subs.length > 0) {
            const best = subs[0];
            const vttUrl = await resolveVttUrl(best.fileId);
            if (vttUrl) {
                subFile = encodeURIComponent(vttUrl);
                subLabel = encodeURIComponent(best.label);
            }
        }

        if (subFile) {
            embedUrl += `&sub_file=${subFile}&sub_label=${subLabel}&sub_default=true`;
        }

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
        
        setTimeout(() => {
            setIframeUrl(embedUrl);
            setTransitionState('playing');
            if (playerControlsTimerRef.current) clearTimeout(playerControlsTimerRef.current);
            playerControlsTimerRef.current = setTimeout(() => setShowPlayerControls(false), 2000); // Hide faster
            
            // Auto-focus the iframe
            setTimeout(() => {
                if (iframeRef.current) iframeRef.current.focus();
            }, 1500);
        }, 700);
    };

    // Handle Keyboard shortcuts for player
    useEffect(() => {
        const handleKeyDown = (e) => {
            if (transitionState === 'playing' || iframeUrl) {
                if (e.key === 'Escape') {
                    handleClosePlayer();
                }
                if (e.key === 'f' || e.key === 'F') {
                    if (isElectron) {
                        ipcRenderer.send('window-toggle-fullscreen');
                    }
                }
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [transitionState, iframeUrl]);


    // WATCH TIME TRACKER
    const secondsWatchedRef = useRef(0);
    useEffect(() => {
        if (transitionState !== 'playing') return;
        const interval = setInterval(async () => {
            secondsWatchedRef.current += 1;
            if (secondsWatchedRef.current >= 60) {
                secondsWatchedRef.current -= 60;
                try {
                    const { data: userData } = await supabase.auth.getUser();
                    const user = userData?.user;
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
        }, 1000);
        return () => clearInterval(interval);
    }, [transitionState]);

    useEffect(() => {
        if (iframeUrl || showSendModal || showQualityPicker || showSeriesPicker || showServerPicker || showTrailer) {
            document.body.classList.add('modal-open');
        } else {
            document.body.classList.remove('modal-open');
        }
    }, [iframeUrl, showSendModal, showQualityPicker, showSeriesPicker, showServerPicker, showTrailer]);

    if (!data) return (
        <div className="pc-screen pc-detail-page" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh' }}>
            <BingoLogo size={48} fontSize={32} style={{ justifyContent: 'center' }} />
        </div>
    );

    return (
        <div className="pc-screen pc-detail-page animate-fade-in" ref={scrollRef}>
            <button className="pc-back-btn" onClick={() => navigate(-1)}>
                <ArrowLeft size={24} />
                <span>Back</span>
            </button>

            <div className="pc-detail-hero">
                <img
                    src={data.backdrop}
                    alt="Backdrop"
                    className="pc-detail-bg"
                />
                <div className="pc-detail-gradient"></div>

                <div className="pc-detail-hero-content">
                    <div className="pc-detail-left">
                        <img src={data.image} alt={data.title} className="pc-detail-poster" />
                    </div>
                    <div className="pc-detail-right">
                        <h1 className="pc-detail-title">{data.title}</h1>
                        <div className="pc-detail-meta">
                            <span className="pc-meta-tag">{data.year}</span>
                            <span className="pc-meta-dot"></span>
                            <span className="pc-meta-tag">{data.genres.join(' / ')}</span>
                            <span className="pc-meta-dot"></span>
                            <span className="pc-meta-tag">{data.type === 'Series' ? (seriesSeasons.length + ' Seasons') : data.duration}</span>
                        </div>
                        
                        <div className="pc-rating-row">
                            <ImdbRating
                                title={data.title}
                                year={data.year === 'N/A' ? null : data.year}
                                type={data.type}
                                fallback={data.rating}
                                withBadge={true}
                            />
                        </div>

                        <div className="pc-synopsis">
                            <p>{data.summary.replace(/<[^>]*>/g, '')}</p>
                        </div>

                        <div className="pc-detail-actions">
                            <button className="pc-btn-play" onClick={handlePlay}>
                                <Play size={24} fill="white" />
                                <span>{data.type === 'Series' ? 'Watch Series' : 'Watch Now'}</span>
                            </button>
                            {data.trailer && (
                                <button className="pc-btn-outline" onClick={() => setShowTrailer(true)}>
                                    <Play size={24} />
                                    <span>Trailer</span>
                                </button>
                            )}
                            <WatchlistButton data={data} id={id} />
                            <button className="pc-btn-icon" onClick={() => setShowSendModal(true)} title="Send to Friend">
                                <MessageCircle size={24} />
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            <div className="pc-detail-body">
                <section className="pc-section">
                    <h3 className="pc-section-title">Cast</h3>
                    <div className="pc-cast-grid">
                        {data.cast?.map((person, idx) => (
                            <div className="pc-cast-card" key={idx}>
                                <div className="pc-cast-img">
                                    <img src={person.image} alt={person.name} />
                                </div>
                                <div className="pc-cast-info">
                                    <div className="pc-cast-name">{person.name}</div>
                                    <div className="pc-cast-role">{person.role}</div>
                                </div>
                            </div>
                        ))}
                    </div>
                </section>

                {data.recommendations && data.recommendations.length > 0 && (
                    <section className="pc-section">
                        <h3 className="pc-section-title">More Like This</h3>
                        <div className="pc-recommendations-grid">
                            {data.recommendations.map(rec => (
                                <div className="pc-movie-card" key={rec.id} onClick={() => navigate(`/detail/${rec.id}`)}>
                                    <div className="pc-card-img">
                                        <img src={rec.image} alt={rec.title} />
                                        <div className="pc-card-overlay">
                                            <Play fill="white" size={40} />
                                        </div>
                                    </div>
                                    <h4 className="pc-card-title">{rec.title}</h4>
                                    <div className="pc-card-meta">{rec.year} • {rec.genre}</div>
                                </div>
                            ))}
                        </div>
                    </section>
                )}
            </div>

            {/* Trailer Modal */}
            {showTrailer && data.trailer && createPortal(
                <div className="pc-modal-overlay" onClick={() => setShowTrailer(false)}>
                    <div className="pc-trailer-content" onClick={(e) => e.stopPropagation()}>
                        <button className="pc-modal-close" onClick={() => setShowTrailer(false)}>
                            <X size={32} />
                        </button>
                        <iframe
                            src={`https://www.youtube.com/embed/${data.trailer}?autoplay=1&rel=0`}
                            allow="autoplay; encrypted-media"
                            allowFullScreen
                        ></iframe>
                    </div>
                </div>,
                document.body
            )}

            {/* In-App Send Modal */}
            {showSendModal && (
                <InAppSendModal data={data} id={id} onClose={() => setShowSendModal(false)} />
            )}

            {/* Series Picker */}
            {showSeriesPicker && createPortal(
                <div className="pc-modal-overlay" onClick={() => setShowSeriesPicker(false)}>
                    <div className="pc-series-picker" onClick={(e) => e.stopPropagation()}>
                        <div className="pc-picker-header">
                            <h2>Select Episode</h2>
                            <button className="pc-modal-close" onClick={() => setShowSeriesPicker(false)}><X size={24} /></button>
                        </div>
                        
                        <div className="pc-season-tabs">
                            {seriesSeasons.map(s => (
                                <button
                                    key={s.number}
                                    className={pickerSeason === s.number ? 'active' : ''}
                                    onClick={() => setPickerSeason(s.number)}
                                >
                                    Season {s.number}
                                </button>
                            ))}
                        </div>

                        <div className="pc-episodes-grid">
                            {seriesEpisodes.filter(ep => ep.season === pickerSeason).map(ep => (
                                <div
                                    key={ep.number}
                                    className="pc-episode-card"
                                    onClick={() => { setShowSeriesPicker(false); setServerPickerData({ s: pickerSeason, e: ep.number }); setShowServerPicker(true); }}
                                >
                                    <div className="pc-ep-img">
                                        <img src={ep.image?.medium || data.image} alt={ep.name} />
                                        <div className="pc-ep-play"><Play size={20} fill="white" /></div>
                                    </div>
                                    <div className="pc-ep-info">
                                        <h4>{ep.number}. {ep.name}</h4>
                                        <p>Episode {ep.number}</p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>,
                document.body
            )}

            {/* Server Picker */}
            {showServerPicker && createPortal(
                <div className="pc-modal-overlay" onClick={() => setShowServerPicker(false)}>
                    <div className="pc-server-picker" onClick={(e) => e.stopPropagation()}>
                        <div className="pc-picker-header">
                            <h2>Select Source</h2>
                            <button className="pc-modal-close" onClick={() => setShowServerPicker(false)}><X size={24} /></button>
                        </div>
                        <div className="pc-server-list">
                            <button onClick={() => { setShowServerPicker(false); startPlay(serverPickerData.s, serverPickerData.e, 'vidsrc'); }}>
                                <div className="pc-server-icon"><Zap size={24} fill="#e50914" /></div>
                                <div className="pc-server-info">
                                    <strong>Server 1 (VIDSRC)</strong>
                                    <span>Fast streaming, best for PC</span>
                                </div>
                                <ChevronRight size={24} />
                            </button>
                            <button onClick={() => { setShowServerPicker(false); startPlay(serverPickerData.s, serverPickerData.e, 'vidlink'); }}>
                                <div className="pc-server-icon"><Zap size={24} /></div>
                                <div className="pc-server-info">
                                    <strong>Server 2 (VIDLINK)</strong>
                                    <span>Stable high-quality source</span>
                                </div>
                                <ChevronRight size={24} />
                            </button>
                        </div>
                    </div>
                </div>,
                document.body
            )}

            {/* Player Portal (Movies/Series Player) */}
            {(iframeUrl || transitionState === 'opening' || transitionState === 'closing') && createPortal(
                <div 
                    className="pc-player-overlay" 
                    style={{
                        position: 'fixed',
                        inset: 0,
                        zIndex: 999999,
                        background: '#000',
                        display: 'flex',
                        flexDirection: 'column',
                        animation: transitionState === 'opening' ? 'fadeIn 0.5s ease' : 'none'
                    }}
                >
                        {/* Hover Zone for Controls */}
                        <div 
                            style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '80px', zIndex: 110 }}
                            onMouseMove={startPlayerControlsTimer}
                        />

                        {/* Floating Player Header */}
                        {(showPlayerControls || transitionState === 'opening') && (
                            <div className="pc-player-floating-header" style={{
                                position: 'absolute',
                                top: 0,
                                left: 0,
                                right: 0,
                                zIndex: 120,
                                padding: '15px 25px',
                                background: 'linear-gradient(to bottom, rgba(0,0,0,0.9) 0%, rgba(0,0,0,0.5) 70%, transparent 100%)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                transition: 'all 0.4s cubic-bezier(0.4, 0, 0.2, 1)',
                                transform: showPlayerControls ? 'translateY(0)' : 'translateY(-100%)',
                                opacity: showPlayerControls ? 1 : 0,
                                WebkitAppRegion: 'drag'
                            }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '20px', WebkitAppRegion: 'no-drag' }}>
                                    <button 
                                        onClick={handleClosePlayer}
                                        className="player-back-btn"
                                        style={{ 
                                            background: 'rgba(255,255,255,0.15)', 
                                            border: 'none', 
                                            color: '#fff', 
                                            width: '45px', 
                                            height: '45px', 
                                            borderRadius: '50%', 
                                            cursor: 'pointer',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            backdropFilter: 'blur(10px)',
                                            transition: 'transform 0.2s'
                                        }}
                                        onMouseOver={(e) => e.currentTarget.style.transform = 'scale(1.1)'}
                                        onMouseOut={(e) => e.currentTarget.style.transform = 'scale(1)'}
                                    >
                                        <ArrowLeft size={26} strokeWidth={2.5} />
                                    </button>
                                    <div>
                                        <h3 style={{ color: '#fff', margin: 0, fontSize: '20px', fontWeight: 700, textShadow: '0 2px 10px rgba(0,0,0,0.5)' }}>{data?.title}</h3>
                                        <p style={{ color: 'rgba(255,255,255,0.6)', margin: 0, fontSize: '13px' }}>
                                            {data?.type === 'Series' ? `Season ${serverPickerData.s} Episode ${serverPickerData.e}` : data?.year}
                                        </p>
                                    </div>
                                </div>

                                {isElectron && (
                                    <div style={{ display: 'flex', gap: '15px', WebkitAppRegion: 'no-drag', alignItems: 'center' }}>
                                        <button 
                                            onClick={() => ipcRenderer.send('window-minimize')}
                                            style={{ background: 'transparent', border: 'none', color: 'rgba(255,255,255,0.6)', cursor: 'pointer', padding: '10px', borderRadius: '8px' }}
                                            className="win-btn-hover"
                                        >
                                            <Minus size={22} />
                                        </button>
                                        <button 
                                            onClick={() => ipcRenderer.send('window-maximize')}
                                            style={{ background: 'transparent', border: 'none', color: 'rgba(255,255,255,0.6)', cursor: 'pointer', padding: '10px', borderRadius: '8px' }}
                                            className="win-btn-hover"
                                        >
                                            <Maximize size={20} />
                                        </button>
                                        <button 
                                            onClick={() => ipcRenderer.send('window-toggle-fullscreen')}
                                            style={{ background: 'rgba(255,255,255,0.1)', border: 'none', color: '#fff', cursor: 'pointer', padding: '10px 15px', borderRadius: '12px', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '14px', fontWeight: 600 }}
                                        >
                                            <Maximize size={18} style={{ transform: 'rotate(45deg)' }} />
                                            {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                                        </button>
                                    </div>
                                )}
                            </div>
                        )}

                        {(!iframeUrl || transitionState === 'opening') && (
                            <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', zIndex: 5, background: '#000' }}>
                                <div className="premium-loader"></div>
                            </div>
                        )}
                        {iframeUrl && (
                            <iframe
                                ref={iframeRef}
                                src={iframeUrl}
                                allowFullScreen
                                webkitallowfullscreen="true"
                                mozallowfullscreen="true"
                                allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                                style={{ width: '100%', height: '100%', border: 'none', opacity: transitionState === 'opening' ? 0 : 1, transition: 'opacity 1s ease' }}
                                onMouseMove={startPlayerControlsTimer}
                                onLoad={() => {
                                   if (transitionState === 'opening') {
                                       setTimeout(() => setTransitionState('none'), 500);
                                   }
                                }}
                            />
                        )}
                    </div>,
                    document.body
            )}
        </div>
    );
}
