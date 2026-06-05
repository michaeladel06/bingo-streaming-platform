import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Play, X, Plus, Check, ChevronDown, Zap } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import { showInterstitialAd, VIDEO_AD_URL } from '../utils/admob';
import BingoLogo from '../components/BingoLogo';
import ImdbRating from '../components/ImdbRating';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { ScreenOrientation } from '@capacitor/screen-orientation';
import { StatusBar } from '@capacitor/status-bar';
import { preloadImage, persistentCache, useScrollRestore } from '../utils/performance';
import PullToRefresh from '../components/PullToRefresh';

const CACHE_KEY = 'bingo_home_data';
const CACHE_TTL = 1000 * 60 * 30; // 30 minutes for persistent cache

const TMDB_TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJhdWQiOiIwMDA5ZmMwNzFkNjQ4ZjBiZGRhNDU4NzMwNzE4MTRiYiIsIm5iZiI6MTc3NTA3MTIxOS4wMSwic3ViIjoiNjljZDZmZjNlOGI0MGNiMTMyNmRmNDBhIiwic2NvcGVzIjpbImFwaV9yZWFkIl0sInZlcnNpb24iOjF9.RgX4r8PUdfh67RVaPvAnUxPGcDUDONCRDIeeuvx7m7A';
const tmdbFetch = async (url, retries = 2) => {
   for (let i = 0; i <= retries; i++) {
      try {
         const res = await fetch(url, { headers: { Authorization: `Bearer ${TMDB_TOKEN}` } });
         if (!res.ok) throw new Error(`HTTP ${res.status}`);
         return await res.json();
      } catch (err) {
         if (i === retries) throw err;
         await new Promise(r => setTimeout(r, 1000 * (i + 1))); // Exponential backoff
      }
   }
};

const MovieCard = React.memo(({ show, navigate }) => {
   const [loaded, setLoaded] = useState(false);
   return (
      <div className="home-card-premium" style={{ width: '150px', flexShrink: 0, marginRight: '2px' }} key={show.id} onClick={() => navigate(`/detail/${show.id}?type=${show.type === 'Series' ? 'tv' : 'movie'}`)} draggable="false">
         <div style={{ aspectRatio: '2/3', overflow: 'hidden', borderRadius: '16px', background: '#111', position: 'relative' }}>
            {!loaded && <div className="shimmer-bg" style={{ position: 'absolute', inset: 0 }} />}
            <img
               src={show.image}
               alt={show.title}
               onLoad={() => setLoaded(true)}
               className={loaded ? 'img-loaded' : ''}
               style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: loaded ? 1 : 0 }}
               loading="lazy"
            />
         </div>
         <div className="mlt-title" style={{ marginTop: '8px' }}>{show.title}</div>
         <div className="mlt-sub">{show.year} • {show.genres[0]}</div>
      </div>
   );
});

const BannerCard = React.memo(({ show, navigate }) => {
   const [loaded, setLoaded] = useState(false);
   return (
      <div className="home-banner-premium" style={{ width: '300px', flexShrink: 0, marginRight: '2px' }} key={show.id} onClick={() => navigate(`/detail/${show.id}?type=${show.type === 'Series' ? 'tv' : 'movie'}`)} draggable="false">
         <div className="home-banner-img-wrap" style={{ aspectRatio: '16/9', overflow: 'hidden', borderRadius: '12px', background: '#111', position: 'relative' }}>
            {!loaded && <div className="shimmer-bg" style={{ position: 'absolute', inset: 0 }} />}
            <img
               src={show.backdrop}
               alt={show.title}
               onLoad={() => setLoaded(true)}
               className={loaded ? 'img-loaded' : ''}
               style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: loaded ? 1 : 0 }}
               loading="lazy"
            />
         </div>
         <div className="mlt-title">{show.title}</div>
      </div>
   );
});

const SkeletonHero = () => (
    <div style={{ width: '100%', height: '65svh', background: 'linear-gradient(180deg, #111 0%, #080808 100%)', position: 'relative', overflow: 'hidden' }}>
      <div style={{ width: '100%', height: '100%', background: 'linear-gradient(90deg, #1a1a1a 25%, #252525 50%, #1a1a1a 75%)', backgroundSize: '200% 100%', animation: 'shimmer 1.5s infinite', opacity: 0.5 }} />
   </div>
);

const SkeletonHomeCard = () => (
   <div style={{ display: 'flex', flexDirection: 'column', width: '150px', flexShrink: 0, marginRight: '4px' }}>
      <div style={{ width: '100%', aspectRatio: '2/3', borderRadius: '12px', background: 'linear-gradient(90deg, #1a1a1a 25%, #252525 50%, #1a1a1a 75%)', backgroundSize: '200% 100%', animation: 'shimmer 1.5s infinite', marginBottom: '8px' }} />
      <div style={{ height: '12px', borderRadius: '4px', background: '#1a1a1a', marginBottom: '4px', width: '80%' }} />
      <div style={{ height: '10px', borderRadius: '4px', background: '#141414', width: '50%' }} />
   </div>
);

const SkeletonHomeBanner = () => (
   <div style={{ display: 'flex', flexDirection: 'column', width: '300px', flexShrink: 0, marginRight: '4px' }}>
      <div style={{ width: '100%', aspectRatio: '16/9', borderRadius: '12px', background: 'linear-gradient(90deg, #1a1a1a 25%, #252525 50%, #1a1a1a 75%)', backgroundSize: '200% 100%', animation: 'shimmer 1.5s infinite', marginBottom: '8px' }} />
      <div style={{ height: '12px', borderRadius: '4px', background: '#1a1a1a', marginBottom: '4px', width: '80%' }} />
   </div>
);

export default function Home() {
   const navigate = useNavigate();
   const [hero, setHero] = useState(null);
   const [trendingMovies, setTrendingMovies] = useState([]);
   const [trendingSeries, setTrendingSeries] = useState([]);
   const [critical, setCritical] = useState([]);
   const [loading, setLoading] = useState(true);
   const [inWatchlist, setInWatchlist] = useState(false);
   const [userId, setUserId] = useState(null);
   const [continueWatching, setContinueWatching] = useState([]);
   const [playerUrl, setPlayerUrl] = useState(null);
   const [playerState, setPlayerState] = useState('none'); // 'none' | 'opening' | 'playing' | 'closing'
   const [showControls, setShowControls] = useState(true);
   const [showServerPicker, setShowServerPicker] = useState(false);
   const [serverPickerData, setServerPickerData] = useState(null);
   // Ad states
   const [isPremium, setIsPremium] = useState(false);
   const [showAdPopup, setShowAdPopup] = useState(false);
   const [pendingPlayItem, setPendingPlayItem] = useState(null);
   const [pendingPlayServer, setPendingPlayServer] = useState('vidlink');
   const [adPlayingSimulated, setAdPlayingSimulated] = useState(false);
   const [adCountdown, setAdCountdown] = useState(5);
   const [isWatchlistAnimating, setIsWatchlistAnimating] = useState(false);
   const controlsTimerRef = useRef(null);
   const contentRef = useRef(null);

   const scrollRef = useRef(null);
   useScrollRestore('home_screen', scrollRef);

   const fetchHomeData = async () => {
      const [tvRaw, moviesRaw, topRaw] = await Promise.all([
         tmdbFetch('https://api.themoviedb.org/3/trending/tv/day?language=en-US'),
         tmdbFetch('https://api.themoviedb.org/3/trending/movie/day?language=en-US'),
         tmdbFetch('https://api.themoviedb.org/3/movie/top_rated?language=en-US&page=1')
      ]);

      const tvMix = (tvRaw.results || []).map(s => ({
         id: 'ts' + s.id,
         type: 'Series',
         title: s.name,
         year: s.first_air_date ? s.first_air_date.substring(0, 4) : 'N/A',
         rating: s.vote_average || 0,
         image: s.poster_path ? `https://image.tmdb.org/t/p/w500${s.poster_path}` : '',
         backdrop: s.backdrop_path ? `https://image.tmdb.org/t/p/original${s.backdrop_path}` : '',
         overview: s.overview || '',
         genres: ['Series']
      })).filter(x => x.image !== '');

      const moviesMix = (moviesRaw.results || []).map(m => ({
         id: 'tm' + m.id,
         type: 'Movie',
         title: m.title,
         year: m.release_date ? m.release_date.substring(0, 4) : 'N/A',
         rating: m.vote_average || 0,
         image: m.poster_path ? `https://image.tmdb.org/t/p/w500${m.poster_path}` : '',
         backdrop: m.backdrop_path ? `https://image.tmdb.org/t/p/original${m.backdrop_path}` : '',
         overview: m.overview || '',
         genres: ['Movie']
      })).filter(x => x.image !== '');

      const topMix = (topRaw.results || []).map(m => ({
         id: 'tm' + m.id,
         type: 'Movie',
         title: m.title,
         year: m.release_date ? m.release_date.substring(0, 4) : 'N/A',
         rating: m.vote_average || 0,
         image: m.poster_path ? `https://image.tmdb.org/t/p/w500${m.poster_path}` : '',
         backdrop: m.backdrop_path ? `https://image.tmdb.org/t/p/original${m.backdrop_path}` : '',
         overview: m.overview || '',
         genres: ['Movie']
      })).filter(x => x.image !== '');

      const allData = [...tvMix, ...moviesMix, ...topMix];
      const heroItem = allData.length > 0 ? allData[Math.floor(Math.random() * allData.length)] : null;

      if (heroItem) preloadImage(heroItem.backdrop);
      if (moviesMix.length > 0) preloadImage(moviesMix[0].image);

      setHero(heroItem);
      setTrendingMovies(moviesMix);
      setTrendingSeries(tvMix);
      setCritical(topMix);
      setLoading(false);

      persistentCache.set(CACHE_KEY, {
         hero: heroItem,
         trendingMovies: moviesMix,
         trendingSeries: tvMix,
         critical: topMix
      });
   };

   useEffect(() => {
      const cached = persistentCache.get(CACHE_KEY);
      let needsFetch = true;

      if (cached) {
         setHero(cached.hero);
         setTrendingMovies(cached.trendingMovies);
         setTrendingSeries(cached.trendingSeries);
         setCritical(cached.critical);

         if (Date.now() - cached.timestamp < CACHE_TTL) {
            setLoading(false);
            needsFetch = false;
         }
      }

      if (!needsFetch) return;

      fetchHomeData().catch((err) => {
         console.error(err);
         setLoading(false);
      });
   }, []);

   useEffect(() => {
      const cw = JSON.parse(localStorage.getItem('bingo_continue_watching') || '[]');
      setContinueWatching(cw);
   }, []);

   // Check premium status
   useEffect(() => {
      supabase.auth.getUser().then(({ data }) => {
         if (data?.user) {
            supabase.from('profiles').select('is_premium').eq('id', data.user.id).single().then(({ data: profile }) => {
               setIsPremium(profile?.is_premium || false);
            });
         }
      });
   }, []);

   // Ad interception for Continue Watching
   const handleContinueWatchingPlay = (item, server = 'vidlink') => {
      if (!isPremium) {
         setPendingPlayItem(item);
         setPendingPlayServer(server);
         setShowAdPopup(true);
         return;
      }
      launchPlayer(item, server);
   };

   const handleAdModalWatch = () => {
      if (!pendingPlayItem) return;
      
      showInterstitialAd((success) => {
         setShowAdPopup(false);
         if (pendingPlayItem) {
            launchPlayer(pendingPlayItem, pendingPlayServer);
            setPendingPlayItem(null);
         }
      });
   };

   // ── Inline player for Continue Watching ──────────────────────────────────
   const startControlsTimer = () => {
      if (showControls) {
         setShowControls(false);
         if (controlsTimerRef.current) clearTimeout(controlsTimerRef.current);
      } else {
         setShowControls(true);
         if (controlsTimerRef.current) clearTimeout(controlsTimerRef.current);
         controlsTimerRef.current = setTimeout(() => setShowControls(false), 4000);
      }
   };

   const launchPlayer = async (item, server = 'vidlink') => {
      const type = item.type === 'Series' ? 'tv' : 'movie';
      const cleanId = item.id?.replace(/^[a-zA-Z]+/, '') || item.tmdb_id;
      const baseUrl = server === 'vidsrc' ? 'https://vidsrc.me/embed' : 'https://vidlink.pro';

      let embedUrl = item.type === 'Series'
         ? `${baseUrl}/tv/${cleanId}/${item.season || 1}/${item.episode || 1}?autoplay=true&key=bingo2024`
         : `${baseUrl}/movie/${cleanId}?autoplay=true&key=bingo2024`;

      // Kick off player animation immediately — no waiting
      setPlayerState('opening');
      setShowControls(true);
      document.body.classList.add('no-scroll');

      const el = document.documentElement;
      if (el.requestFullscreen) el.requestFullscreen().catch(() => { });
      else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();

      if (Capacitor.isNativePlatform()) {
         StatusBar.setOverlaysWebView({ overlay: true }).catch(() => { });
         if (window.NativeControls) window.NativeControls.setImmersive(true);
         else StatusBar.hide().catch(() => { });
         ScreenOrientation.lock({ orientation: 'landscape' }).catch(() => { });
      }

      // Fetch multiple Arabic subtitles in parallel with the 700ms animation
      const subFetch = item.imdb_id ? (async () => {
         try {
            const osParams = new URLSearchParams({ languages: 'ar', order_by: 'download_count', order_direction: 'desc' });
            osParams.set('imdb_id', item.imdb_id.replace('tt', ''));
            if (item.season) osParams.set('season_number', String(item.season));
            if (item.episode) osParams.set('episode_number', String(item.episode));

            const srchRes = await fetch(`https://api.opensubtitles.com/api/v1/subtitles?${osParams}`, {
               headers: { 'Api-Key': 'uLAesniNzOVJdydKxXURsh63wqiOaoH1', 'User-Agent': 'BingoApp v1' }
            });
            if (!srchRes.ok) return null;
            const srchData = await srchRes.json();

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

            const candidates = (srchData.data || []).slice(0, 10).map((sub, i) => {
               const releaseName = sub.attributes?.release || '';
               return {
                  fileId: sub.attributes?.files?.[0]?.file_id,
                  label: getQualityLabel(releaseName, i),
                  score: scoreRelease(releaseName)
               };
            }).filter(s => s.fileId);

            candidates.sort((a, b) => b.score - a.score);
            const top5 = candidates.slice(0, 5);

            const resolved = await Promise.all(top5.map(async (sub) => {
               try {
                  const dlRes = await fetch('https://api.opensubtitles.com/api/v1/download', {
                     method: 'POST',
                     headers: { 'Api-Key': 'uLAesniNzOVJdydKxXURsh63wqiOaoH1', 'User-Agent': 'BingoApp v1', 'Content-Type': 'application/json' },
                     body: JSON.stringify({ file_id: sub.fileId })
                  });
                  if (!dlRes.ok) return null;
                  const dlData = await dlRes.json();
                  if (!dlData.link) return null;
                  const b64 = btoa(dlData.link).replace(/=/g, '');
                  return { url: `https://ljmqbsmpfmzzhrilctgv.supabase.co/functions/v1/get-subtitles/${b64}.vtt`, label: sub.label };
               } catch { return null; }
            }));

            const valid = resolved.filter(r => r !== null);
            return valid.length > 0 ? valid : null;
         } catch { return null; }
      })() : Promise.resolve(null);

      const timeout = new Promise(resolve => setTimeout(() => resolve(null), 650));
      const subResults = await Promise.race([subFetch, timeout]);

      if (subResults && Array.isArray(subResults) && subResults.length > 0) {
         const best = subResults[0]; // Highest quality sorted result
         embedUrl += `&sub_file=${encodeURIComponent(best.url)}&sub_label=${encodeURIComponent(best.label)}&sub_default=true`;
      }

      setTimeout(() => {
         setPlayerUrl(embedUrl);
         setPlayerState('playing');
         controlsTimerRef.current = setTimeout(() => setShowControls(false), 4000);

         // Ad-blocking focus protection
         const handleBlur = () => {
            if (playerState === 'playing') {
               setTimeout(() => window.focus(), 100);
            }
         };
         window.addEventListener('blur', handleBlur);
         return () => window.removeEventListener('blur', handleBlur);
      }, 700);
   };

   const closePlayer = () => {
      if (controlsTimerRef.current) clearTimeout(controlsTimerRef.current);
      setPlayerState('closing');
      document.body.classList.remove('no-scroll');

      if (Capacitor.isNativePlatform()) {
         ScreenOrientation.lock({ orientation: 'portrait' }).catch(() => { });
         setTimeout(() => {
            StatusBar.setOverlaysWebView({ overlay: false }).catch(() => { });
            if (window.NativeControls) window.NativeControls.setImmersive(false);
            StatusBar.show().catch(() => { });
            const exitFS = document.exitFullscreen || document.webkitExitFullscreen || document.mozCancelFullScreen;
            if (exitFS) exitFS.call(document).catch(() => { });
         }, 300);
      }
      setTimeout(() => {
         setPlayerUrl(null);
         setPlayerState('none');
         setShowControls(true);
      }, 400);
   };

   // Android back button — close player if open
   useEffect(() => {
      if (!Capacitor.isNativePlatform()) return;
      const handler = App.addListener('backButton', ({ canGoBack }) => {
         if (playerUrl || playerState === 'opening' || playerState === 'playing') {
            closePlayer();
         } else if (canGoBack) {
            window.history.back();
         } else {
            App.exitApp();
         }
      });
      return () => { handler.then(h => h.remove()); };
   }, [playerUrl, playerState]);

   useEffect(() => {
      const checkWatchlist = async () => {
         if (!hero) return;
         const { data, error } = await supabase.auth.getUser();
         const user = data?.user;
         if (!user) return;
         setUserId(user.id);

         const cleanId = hero.id.replace(/^[sm]/, '');
         const { data: existing } = await supabase
            .from('watchlist')
            .select('*')
            .eq('user_id', user.id)
            .or(`content_id.eq.${hero.id},content_id.eq.${cleanId}`)
            .single();

         setInWatchlist(!!existing);
      };
      checkWatchlist();
   }, [hero]);

   const toggleWatchlist = async () => {
      if (!userId) { navigate('/auth'); return; }

      // 1. Start Animation & Update UI Immediately (Optimistic)
      setIsWatchlistAnimating(true);
      const newState = !inWatchlist;
      setInWatchlist(newState);

      // Reset animation class after it finishes
      setTimeout(() => setIsWatchlistAnimating(false), 400);

      // 2. Perform Supabase operation in the background
      try {
         const cleanId = hero.id.replace(/^[sm]/, '');
         if (!newState) {
            // Remove from watchlist
            await supabase.from('watchlist').delete()
               .eq('user_id', userId)
               .or(`content_id.eq.${hero.id},content_id.eq.${cleanId}`);
         } else {
            // Add to watchlist
            await supabase.from('watchlist').insert({
               user_id: userId,
               content_id: cleanId,
               title: hero.title,
               image: hero.image,
               type: hero.type === 'Series' ? 'tv' : 'movie',
               year: hero.year.toString(),
               note: ""
            });
         }
      } catch (err) {
         console.error("Watchlist sync error:", err);
         // Optional: rollback if it failed
         // setInWatchlist(!newState);
      }
   };

   const scrollToContent = () => {
      contentRef.current?.scrollIntoView({ behavior: 'smooth' });
   };

   if (loading) {
      return (
         <div className="screen home-page animate-fade-slide">
            <style>{`
              @keyframes shimmer { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }
            `}</style>
            <SkeletonHero />
            <div style={{ height: '20px', margin: '24px 16px 16px', background: '#1a1a1a', width: '180px', borderRadius: '4px', animation: 'shimmer 1.5s infinite' }} />
            <div className="home-scroll-premium" style={{ display: 'flex', overflowX: 'hidden', paddingLeft: '16px' }}>
               {Array.from({ length: 5 }).map((_, i) => <SkeletonHomeCard key={i} />)}
            </div>
            <div style={{ height: '20px', margin: '32px 16px 16px', background: '#1a1a1a', width: '150px', borderRadius: '4px', animation: 'shimmer 1.5s infinite' }} />
            <div className="home-scroll-premium" style={{ display: 'flex', overflowX: 'hidden', paddingLeft: '16px' }}>
               {Array.from({ length: 5 }).map((_, i) => <SkeletonHomeCard key={i} />)}
            </div>
            <div style={{ height: '20px', margin: '32px 16px 16px', background: '#1a1a1a', width: '170px', borderRadius: '4px', animation: 'shimmer 1.5s infinite' }} />
            <div className="home-scroll-premium" style={{ display: 'flex', overflowX: 'hidden', paddingLeft: '16px', paddingBottom: '40px' }}>
               {Array.from({ length: 4 }).map((_, i) => <SkeletonHomeBanner key={i} />)}
            </div>
         </div>
      );
   }

   return (
      <PullToRefresh className="screen home-page animate-fade-slide" ref={scrollRef} onRefresh={fetchHomeData}>
         <div className="top-app-bar">
            <BingoLogo size={34} fontSize={24} />
         </div>

         {/* Hero */}
         <div className="hero-section">
            {hero && (
               <>
                  <div className="hero-bg" style={{ backgroundImage: `url('${hero.backdrop}')` }} />
                  <div className="hero-gradient" />
                  <div className="hero-content">
                     <div className="hero-trending-badge">Trending Now</div>
                     <h1 className="hero-title">{hero.title}</h1>
                     <div className="hero-meta">
                        <div className="info-badges" style={{ gap: '8px', display: 'inline-flex' }}>
                           <ImdbRating
                              title={hero.title}
                              year={hero.year === 'N/A' ? null : hero.year}
                              type={hero.type}
                              fallback={hero.rating}
                              className="imdb-rating-val"
                              withBadge={true}
                           />
                        </div>
                        <span style={{ color: '#a1a1aa', fontSize: '14px' }}>{hero.year} • {hero.type === 'Series' ? 'Series' : 'Movie'}</span>
                     </div>

                     <div className="hero-actions">
                        <button className="btn-play-premium" onClick={() => navigate(`/detail/${hero.id}?type=${hero.type === 'Series' ? 'tv' : 'movie'}`)}>
                           <Play size={24} fill="currentColor" /> Play
                        </button>
                        <button
                           className={`btn-list-premium ${isWatchlistAnimating ? 'watchlist-animate' : ''}`}
                           onClick={toggleWatchlist}
                           aria-label="Toggle Watchlist"
                        >
                           {inWatchlist ? <Check size={24} strokeWidth={3} /> : <Plus size={24} strokeWidth={2} />}
                        </button>
                     </div>
                  </div>
               </>
            )}
         </div>

         {/* Continue Watching */}
         <div ref={contentRef}>
            {continueWatching.length > 0 && (
            <>
               <h2 className="section-label-premium">CONTINUE WATCHING</h2>
               <div className="home-scroll-premium" style={{ display: 'flex', overflowX: 'auto', paddingLeft: '16px', gap: '12px' }}>
                  {continueWatching.map(item => (
                     <div className="home-card-premium" style={{ width: '240px', flexShrink: 0 }} key={item.id} onClick={() => { handleContinueWatchingPlay(item, item.server || 'vidlink'); }}>
                        <div style={{ aspectRatio: '16/9', overflow: 'hidden', borderRadius: '16px', position: 'relative', background: '#111' }}>
                           <img src={item.backdrop || item.image} alt={item.title} style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: 0.8 }} loading="lazy" />
                           <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(0,0,0,0.9) 0%, transparent 60%)' }} />
                           <div style={{ position: 'absolute', bottom: '12px', left: '12px', right: '12px' }}>
                              <h4 style={{ color: '#fff', fontSize: '13px', fontWeight: 700, margin: '0 0 4px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.title}</h4>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                 <span style={{ color: '#e50914', fontSize: '10px', fontWeight: 900, letterSpacing: '0.5px' }}>RESUME</span>
                                 <span style={{ color: '#a1a1aa', fontSize: '10px' }}>{item.type === 'Series' ? `S${item.season} E${item.episode}` : item.year}</span>
                              </div>
                           </div>
                           <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)' }}>
                              <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: 'rgba(229,9,20,0.95)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 8px 24px rgba(0,0,0,0.5)', border: '1px solid rgba(255,255,255,0.2)' }}>
                                 <Play size={18} fill="white" style={{ marginLeft: '2px' }} />
                              </div>
                           </div>
                           <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: '3px', background: 'rgba(255,255,255,0.1)' }}>
                              <div style={{ width: '65%', height: '100%', background: '#e50914', boxShadow: '0 0 10px #e50914' }} />
                           </div>
                        </div>
                     </div>
                  ))}
               </div>
            </>
         )}

         {/* Trending Movies */}
         <h2 className="section-label-premium">TRENDING MOVIES</h2>
         <div className="home-scroll-premium" style={{ display: 'flex', overflowX: 'auto', paddingLeft: '16px' }}>
            {trendingMovies.map(show => (
               <MovieCard key={show.id} show={show} navigate={navigate} />
            ))}
         </div>

         {/* Popular Series */}
         <h2 className="section-label-premium">POPULAR SERIES</h2>
         <div className="home-scroll-premium" style={{ display: 'flex', overflowX: 'auto', paddingLeft: '16px' }}>
            {trendingSeries.map(show => (
               <MovieCard key={show.id} show={show} navigate={navigate} />
            ))}
         </div>

         {/* Top Picks */}
         <h2 className="section-label-premium">TOP PICKS FOR YOU</h2>
         <div className="home-scroll-premium" style={{ display: 'flex', overflowX: 'auto', paddingLeft: '16px', paddingBottom: '40px' }}>
            {critical.map(show => (
               <BannerCard key={show.id} show={show} navigate={navigate} />
            ))}
         </div>
      </div>

         {/* ── Inline Video Player Portal ─────────────────────────────────── */}
          {(playerUrl || playerState === 'opening' || playerState === 'closing') && createPortal(
             <div
                className={playerState === 'closing' ? 'animate-player-close' : 'animate-player-in'}
                style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 1000000, background: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', WebkitTapHighlightColor: 'transparent', userSelect: 'none', WebkitUserSelect: 'none', outline: 'none' }}
             >
               {/* Spinner before iframe loads */}
               {playerState === 'opening' && !playerUrl && (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '20px' }}>
                     <BingoLogo size={38} fontSize={26} />
                     <div style={{ width: '36px', height: '36px', borderRadius: '50%', border: '3px solid rgba(255,255,255,0.1)', borderTop: '3px solid #e50914', animation: 'spin 0.9s linear infinite' }} />
                     <p style={{ color: '#555', fontSize: '12px', letterSpacing: '2px', fontFamily: 'Outfit,sans-serif' }}>STARTING PLAYER</p>
                  </div>
               )}
               {/* Player iframe — overflow hidden, no scrollbar */}
               {playerUrl && (
                   <iframe
                      key={playerUrl}
                      src={playerUrl}
                      allowFullScreen
                      allow="autoplay; fullscreen; picture-in-picture"
                      referrerPolicy="no-referrer"
                      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 'none', background: '#000', overflow: 'hidden', display: 'block', WebkitTapHighlightColor: 'transparent', userSelect: 'none', WebkitUserSelect: 'none', outline: 'none' }}
                      scrolling="no"
                      title="Video Player"
                   />
               )}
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
                        <p style={{ color: '#71717a', fontSize: '13px', margin: 0 }}>Choose a source to resume</p>
                     </div>
                     <button
                        onClick={() => setShowServerPicker(false)}
                        style={{ background: 'rgba(255,255,255,0.05)', border: 'none', borderRadius: '50%', width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff' }}
                     >
                        <X size={20} />
                     </button>
                  </div>

                  <div style={{ padding: '0 24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                     <button
                        onClick={() => { setShowServerPicker(false); launchPlayer(serverPickerData, 'vidsrc'); }}
                        style={{
                           display: 'flex',
                           alignItems: 'center',
                           justifyContent: 'space-between',
                           padding: '20px 24px',
                           borderRadius: '20px',
                           background: 'rgba(255,255,255,0.03)',
                           border: '1px solid rgba(255,255,255,0.05)',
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
                              <div style={{ fontWeight: 700, fontSize: '16px' }}>Server 1 (VIDSRC)</div>
                              <div style={{ fontSize: '12px', color: '#71717a' }}>Ultra fast streaming</div>
                           </div>
                        </div>
                        <Play size={20} fill="white" />
                     </button>

                     <button
                        onClick={() => { setShowServerPicker(false); launchPlayer(serverPickerData, 'vidlink'); }}
                        style={{
                           display: 'flex',
                           alignItems: 'center',
                           justifyContent: 'space-between',
                           padding: '20px 24px',
                           borderRadius: '20px',
                           background: 'rgba(255,255,255,0.03)',
                           border: '1px solid rgba(255,255,255,0.05)',
                           color: '#fff',
                           cursor: 'pointer',
                           textAlign: 'left'
                        }}
                     >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                           <div style={{ width: '40px', height: '40px', borderRadius: '12px', background: 'rgba(255,255,255,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                              <Zap size={20} />
                           </div>
                           <div>
                              <div style={{ fontWeight: 700, fontSize: '16px' }}>Server 2 (VIDLINK)</div>
                              <div style={{ fontSize: '12px', color: '#71717a' }}>High quality stability</div>
                           </div>
                        </div>
                        <Play size={20} fill="white" />
                     </button>
                  </div>
               </div>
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
                  boxShadow: '0 20px 40px rgba(0,0,0,0.5), 0 0 30px rgba(229,9,20,0.1)'
               }}>
                  <div style={{
                     width: '64px',
                     height: '64px',
                     borderRadius: '20px',
                     background: 'linear-gradient(135deg, #e50914, #ff5555)',
                     display: 'flex',
                     alignItems: 'center',
                     justifyContent: 'center',
                     margin: '0 auto 20px',
                     boxShadow: '0 8px 16px rgba(229, 9, 20, 0.2)'
                  }}>
                     <Zap size={28} color="white" fill="white" />
                  </div>
                  <h3 className="modal-title" style={{ fontSize: '22px', marginBottom: '8px', color: '#fff', fontWeight: 800 }}>Support Bingo Free!</h3>
                  <p style={{ color: '#aaa', fontSize: '14px', marginBottom: '24px', lineHeight: '1.5' }}>
                     Watch a quick sponsor video to continue watching <strong>{pendingPlayItem?.title || 'this content'}</strong>, or go premium for ad-free viewing.
                  </p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                     <button
                        onClick={handleAdModalWatch}
                        style={{
                           padding: '16px',
                           borderRadius: '16px',
                           background: '#e50914',
                           color: '#fff',
                           border: 'none',
                           fontWeight: 800,
                           fontSize: '15px',
                           cursor: 'pointer',
                           boxShadow: '0 8px 16px rgba(229, 9, 20, 0.3)',
                           transition: 'all 0.2s'
                        }}
                     >
                        Watch Sponsor Ad
                     </button>
                     <button
                        onClick={() => {
                           setShowAdPopup(false);
                           navigate('/profile');
                        }}
                        style={{
                           padding: '16px',
                           borderRadius: '16px',
                           background: 'rgba(255, 215, 0, 0.1)',
                           color: '#ffd700',
                           border: '1px solid rgba(255, 215, 0, 0.3)',
                           fontWeight: 800,
                           fontSize: '15px',
                           cursor: 'pointer',
                           transition: 'all 0.2s'
                        }}
                     >
                        ⭐ Go Premium (Ad-Free)
                     </button>
                     <button
                        onClick={() => { setShowAdPopup(false); setPendingPlayItem(null); }}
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
      </PullToRefresh>
   );
}
