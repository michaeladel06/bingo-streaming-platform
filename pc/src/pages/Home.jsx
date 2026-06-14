import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Play, X, Plus, Check, ChevronDown, Zap } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import BingoLogo from '../components/BingoLogo';
import ImdbRating from '../components/ImdbRating';
import { preloadImage, persistentCache, useScrollRestore } from '../utils/performance';
import PullToRefresh from '../components/PullToRefresh';

const CACHE_KEY = 'bingo_home_data_pc';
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
      <div className="home-card-premium" key={show.id} onClick={() => navigate(`/detail/${show.id}?type=${show.type === 'Series' ? 'tv' : 'movie'}`)} draggable="false">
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
      <div className="home-banner-premium" key={show.id} onClick={() => navigate(`/detail/${show.id}?type=${show.type === 'Series' ? 'tv' : 'movie'}`)} draggable="false">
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
   <div style={{ width: '100%', height: '100vh', background: 'linear-gradient(180deg, #111 0%, #080808 100%)', position: 'relative', overflow: 'hidden' }}>
      <div style={{ width: '100%', height: '100%', background: 'linear-gradient(90deg, #1a1a1a 25%, #252525 50%, #1a1a1a 75%)', backgroundSize: '200% 100%', animation: 'shimmer 1.5s infinite', opacity: 0.5 }} />
   </div>
);

const SkeletonHomeCard = () => (
   <div style={{ display: 'flex', flexDirection: 'column', width: '220px', flexShrink: 0, marginRight: '24px' }}>
      <div style={{ width: '100%', aspectRatio: '2/3', borderRadius: '12px', background: 'linear-gradient(90deg, #1a1a1a 25%, #252525 50%, #1a1a1a 75%)', backgroundSize: '200% 100%', animation: 'shimmer 1.5s infinite', marginBottom: '8px' }} />
      <div style={{ height: '12px', borderRadius: '4px', background: '#1a1a1a', marginBottom: '4px', width: '80%' }} />
      <div style={{ height: '10px', borderRadius: '4px', background: '#141414', width: '50%' }} />
   </div>
);

const SkeletonHomeBanner = () => (
   <div style={{ display: 'flex', flexDirection: 'column', width: '400px', flexShrink: 0, marginRight: '24px' }}>
      <div style={{ width: '100%', aspectRatio: '16/9', borderRadius: '12px', background: 'linear-gradient(90deg, #1a1a1a 25%, #252525 50%, #1a1a1a 75%)', backgroundSize: '200% 100%', animation: 'shimmer 1.5s infinite', marginBottom: '8px' }} />
      <div style={{ height: '12px', borderRadius: '4px', background: '#1a1a1a', marginBottom: '4px', width: '80%' }} />
   </div>
);

export default function Home() {
   const navigate = useNavigate();
   const [hero, setHero] = useState(null);
   const [heroColor, setHeroColor] = useState({ r: 6, g: 6, b: 8 }); // default dark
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
   const [isWatchlistAnimating, setIsWatchlistAnimating] = useState(false);
   const controlsTimerRef = useRef(null);
   const contentRef = useRef(null);

   const scrollRef = useRef(null);
   useScrollRestore('home_screen_pc', scrollRef);

   // Hero pool — add more IDs here as needed
   const HERO_POOL = [
      'tm278',    // The Shawshank Redemption
      'tm155',    // The Dark Knight
      'tm157336', //Interstailler 
      'tm497',  // The green mile 
      'ts1396',  // Breaking Bad
   ];

   // Manual color overrides — every hero gets its hand-picked color and position
   // Format: 'id': { r, g, b, align: 'X% Y%', isLight: boolean, backdrop: 'url' }
   const HERO_COLOR_OVERRIDES = {
      'tm278': { r: 70, g: 36, b: 21, align: '70% center' }, // Shawshank Redemption
      'tm155': { r: 4, g: 8, b: 28, align: 'right center' },   // Dark Knight
      'tm157336': { r: 183, g: 201, b: 201, align: '20% center', isLight: true },   //Interstellar
      'tm497': { r: 44, g: 36, b: 24, align: '70% center' },  // green mile`
      'ts1396': { r: 75, g: 140, b: 140, align: '70% center', isLight: true },  // Breaking Bad
   };

   const fetchHero = async () => {
      // Pick a random hero, ensuring we don't pick the same one twice in a row
      let randomHeroId = HERO_POOL[Math.floor(Math.random() * HERO_POOL.length)];
      const lastHero = sessionStorage.getItem('last_hero_id');

      if (HERO_POOL.length > 1) {
         while (randomHeroId === lastHero) {
            randomHeroId = HERO_POOL[Math.floor(Math.random() * HERO_POOL.length)];
         }
      }
      sessionStorage.setItem('last_hero_id', randomHeroId);
      const heroType = randomHeroId.startsWith('ts') ? 'tv' : 'movie';
      const cleanHeroId = randomHeroId.replace(/^[a-zA-Z]+/, '');

      const heroDetail = await tmdbFetch(`https://api.themoviedb.org/3/${heroType}/${cleanHeroId}?language=en-US`);

      const override = HERO_COLOR_OVERRIDES[randomHeroId];
      let backdropPath = heroDetail.backdrop_path;

      // If the user specifies a different image index from the API (e.g. backdropIndex: 1 for the 2nd image)
      if (override && override.backdropIndex !== undefined) {
         try {
            const imagesData = await tmdbFetch(`https://api.themoviedb.org/3/${heroType}/${cleanHeroId}/images`);
            if (imagesData.backdrops && imagesData.backdrops.length > override.backdropIndex) {
               backdropPath = imagesData.backdrops[override.backdropIndex].file_path;
            }
         } catch (e) {
            console.error("Failed to fetch alternate backdrop", e);
         }
      }

      const heroItem = {
         id: randomHeroId,
         type: heroType === 'tv' ? 'Series' : 'Movie',
         title: heroDetail.title || heroDetail.name,
         year: (heroDetail.release_date || heroDetail.first_air_date || 'N/A').substring(0, 4),
         rating: heroDetail.vote_average || 0,
         image: heroDetail.poster_path ? `https://image.tmdb.org/t/p/w500${heroDetail.poster_path}` : '',
         backdrop: backdropPath ? `https://image.tmdb.org/t/p/original${backdropPath}` : '',
         overview: heroDetail.overview || '',
         genres: heroDetail.genres?.map(g => g.name) || [heroType === 'tv' ? 'Series' : 'Movie']
      };

      if (heroItem.backdrop) preloadImage(heroItem.backdrop);

      // Apply overrides: custom color, alignment, and custom backdrop image
      if (override) {
         if (override.backdrop) heroItem.backdrop = override.backdrop;
         setHeroColor(override);
         if (override.isLight) {
            document.body.classList.add('hero-is-light');
         } else {
            document.body.classList.remove('hero-is-light');
         }
      } else {
         setHeroColor({ r: 6, g: 6, b: 8 });
         document.body.classList.remove('hero-is-light');
      }

      setHero(heroItem);
   };

   const fetchSections = async () => {
      // Fetch section data (these are cached)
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

      setTrendingMovies(moviesMix);
      setTrendingSeries(tvMix);
      setCritical(topMix);

      persistentCache.set(CACHE_KEY, {
         trendingMovies: moviesMix,
         trendingSeries: tvMix,
         critical: topMix
      });
   };

   const fetchHomeData = async () => {
      await Promise.all([fetchHero(), fetchSections()]);
      setLoading(false);
   };

   useEffect(() => {
      const cached = persistentCache.get(CACHE_KEY);

      // Always fetch a fresh hero (never cached)
      fetchHero().catch(err => console.error('Hero fetch failed:', err));

      // Use cached sections if fresh, otherwise fetch
      if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
         setTrendingMovies(cached.trendingMovies);
         setTrendingSeries(cached.trendingSeries);
         setCritical(cached.critical);
         setLoading(false);
      } else {
         fetchSections().catch(err => console.error('Section fetch failed:', err));
         setLoading(false);
      }

      // Cleanup light mode class when leaving Home page
      return () => {
         document.body.classList.remove('hero-is-light');
      };
   }, []);

   useEffect(() => {
      const cw = JSON.parse(localStorage.getItem('bingo_continue_watching') || '[]');
      setContinueWatching(cw);
   }, []);

   const launchPlayer = async (item, server = 'vidlink') => {
      const cleanId = item.id?.replace(/^[a-zA-Z]+/, '') || item.tmdb_id;
      const baseUrl = server === 'vidsrc' ? 'https://vidsrc-embed.ru/embed' : 'https://vidlink.pro';

      let embedUrl = item.type === 'Series'
         ? `${baseUrl}/tv/${cleanId}/${item.season || 1}/${item.episode || 1}?autoplay=true&key=bingo2024`
         : `${baseUrl}/movie/${cleanId}?autoplay=true&key=bingo2024`;

      setPlayerState('opening');
      setShowControls(true);
      document.body.classList.add('no-scroll');

      // Fetch multiple Arabic subtitles in parallel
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

            const candidates = (srchData.data || []).slice(0, 10).map((sub, i) => {
               return {
                  fileId: sub.attributes?.files?.[0]?.file_id,
                  label: `عربي - ${sub.attributes?.release?.toUpperCase() || i}`,
               };
            }).filter(s => s.fileId);

            const resolved = await Promise.all(candidates.slice(0, 3).map(async (sub) => {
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
         const best = subResults[0];
         embedUrl += `&sub_file=${encodeURIComponent(best.url)}&sub_label=${encodeURIComponent(best.label)}&sub_default=true`;
      }

      setTimeout(() => {
         setPlayerUrl(embedUrl);
         setPlayerState('playing');
         controlsTimerRef.current = setTimeout(() => setShowControls(false), 4000);
      }, 700);
   };

   const closePlayer = () => {
      if (controlsTimerRef.current) clearTimeout(controlsTimerRef.current);
      setPlayerState('closing');
      document.body.classList.remove('no-scroll');

      const exitFS = document.exitFullscreen || document.webkitExitFullscreen || document.mozCancelFullScreen;
      if (exitFS) exitFS.call(document).catch(() => { });

      setTimeout(() => {
         setPlayerUrl(null);
         setPlayerState('none');
         setShowControls(true);
      }, 400);
   };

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

      setIsWatchlistAnimating(true);
      const newState = !inWatchlist;
      setInWatchlist(newState);

      setTimeout(() => setIsWatchlistAnimating(false), 400);

      try {
         const cleanId = hero.id.replace(/^[sm]/, '');
         if (!newState) {
            await supabase.from('watchlist').delete()
               .eq('user_id', userId)
               .or(`content_id.eq.${hero.id},content_id.eq.${cleanId}`);
         } else {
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
      }
   };

   const scrollToContent = () => {
      const target = contentRef.current;
      const container = scrollRef.current?.containerRef?.current || document.querySelector('.main-content') || window;
      if (!target) return;

      const targetPosition = target.getBoundingClientRect().top + (container === window ? window.scrollY : container.scrollTop) - 90; // -90 for top nav
      const startPosition = container === window ? window.scrollY : container.scrollTop;
      const distance = targetPosition - startPosition;
      const duration = 1200;
      let start = null;

      const premiumEasing = (t) => t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2; // EaseInOutQuart

      const step = (timestamp) => {
         if (!start) start = timestamp;
         const progress = timestamp - start;
         const percentage = Math.min(progress / duration, 1);
         const easing = premiumEasing(percentage);

         if (container === window) {
            window.scrollTo(0, startPosition + distance * easing);
         } else {
            container.scrollTop = startPosition + distance * easing;
         }

         if (progress < duration) {
            window.requestAnimationFrame(step);
         }
      };

      window.requestAnimationFrame(step);
   };

   if (loading) {
      return (
         <div className="screen home-page animate-fade-slide">
            <style>{`
               @keyframes shimmer { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }
            `}</style>
            <SkeletonHero />
            <div style={{ height: '24px', margin: '60px 60px 24px', background: '#1a1a1a', width: '250px', borderRadius: '4px', animation: 'shimmer 1.5s infinite' }} />
            <div className="home-scroll-premium" style={{ display: 'flex', overflowX: 'hidden' }}>
               {Array.from({ length: 6 }).map((_, i) => <SkeletonHomeCard key={i} />)}
            </div>
            <div style={{ height: '24px', margin: '60px 60px 24px', background: '#1a1a1a', width: '220px', borderRadius: '4px', animation: 'shimmer 1.5s infinite' }} />
            <div className="home-scroll-premium" style={{ display: 'flex', overflowX: 'hidden' }}>
               {Array.from({ length: 6 }).map((_, i) => <SkeletonHomeCard key={i} />)}
            </div>
         </div>
      );
   }

   return (
      <PullToRefresh className="screen home-page animate-fade-slide" ref={scrollRef} onRefresh={fetchHomeData}>
         {/* Hero */}
         <div className="hero-section">
            {hero && (
               <>
                  <div className="hero-bg" style={{
                     backgroundImage: `url('${hero.backdrop}')`,
                     backgroundPosition: HERO_COLOR_OVERRIDES[hero.id]?.align || 'center center'
                  }} />
                  <div className="hero-gradient" style={{
                     background: `
                          linear-gradient(to right,
                            rgb(${heroColor.r}, ${heroColor.g}, ${heroColor.b}) 0%,
                            rgba(${heroColor.r}, ${heroColor.g}, ${heroColor.b}, 0.97) 18%,
                            rgba(${heroColor.r}, ${heroColor.g}, ${heroColor.b}, 0.88) 32%,
                            rgba(${heroColor.r}, ${heroColor.g}, ${heroColor.b}, 0.72) 46%,
                            rgba(${heroColor.r}, ${heroColor.g}, ${heroColor.b}, 0.50) 58%,
                            rgba(${heroColor.r}, ${heroColor.g}, ${heroColor.b}, 0.26) 70%,
                            rgba(${heroColor.r}, ${heroColor.g}, ${heroColor.b}, 0.08) 84%,
                            transparent 100%
                          ),
                          linear-gradient(to top,
                            rgb(${heroColor.r}, ${heroColor.g}, ${heroColor.b}) 0%,
                            rgba(${heroColor.r}, ${heroColor.g}, ${heroColor.b}, 0.45) 18%,
                            rgba(${heroColor.r}, ${heroColor.g}, ${heroColor.b}, 0.08) 32%,
                            transparent 48%
                          )
                        `
                  }} />
                  <div className={`hero-content ${HERO_COLOR_OVERRIDES[hero.id]?.isLight ? 'theme-light' : ''}`}>
                     <h1 className="hero-title">{hero.title}</h1>
                     <div className="hero-meta">
                        <span>{hero.year} • {hero.genres[0]}</span>
                        <div className="info-badges" style={{ gap: '12px', marginLeft: '16px', display: 'inline-flex' }}>
                           <ImdbRating
                              title={hero.title}
                              year={hero.year === 'N/A' ? null : hero.year}
                              type={hero.type}
                              fallback={hero.rating}
                              className="imdb-rating-val"
                              withBadge={true}
                           />
                        </div>
                     </div>

                     {hero.overview && (
                        <p className="hero-synopsis">{hero.overview}</p>
                     )}

                     <div className="hero-actions">
                        <button className="btn-play-premium" onClick={() => navigate(`/detail/${hero.id}?type=${hero.type === 'Series' ? 'tv' : 'movie'}`)}>
                           <Play size={20} fill="currentColor" /> Watch Now
                        </button>
                        <button
                           className={`btn-list-premium ${isWatchlistAnimating ? 'watchlist-animate' : ''}`}
                           onClick={toggleWatchlist}
                        >
                           {inWatchlist ? <Check size={20} strokeWidth={3} /> : <Plus size={20} strokeWidth={2} />}
                           {inWatchlist ? ' Added to favourites' : ' Add to favourites'}
                        </button>
                     </div>
                  </div>
                  <div className="hero-scroll-indicator" onClick={scrollToContent}>
                     <div className="mouse-pill">
                        <div className="mouse-wheel"></div>
                     </div>
                     <ChevronDown size={28} strokeWidth={3} style={{ opacity: 0.6 }} />
                  </div>
               </>
            )}
         </div>

         {/* Content Area */}
         <div ref={contentRef} style={{ paddingTop: '20px' }}>
            {continueWatching.length > 0 && (
               <>
                  <h2 className="section-label-premium">CONTINUE WATCHING</h2>
                  <div className="home-scroll-premium" style={{ display: 'flex', overflowX: 'auto', gap: '24px' }}>
                     {continueWatching.map(item => (
                        <div className="home-card-premium" style={{ width: '320px', flexShrink: 0 }} key={item.id} onClick={() => { launchPlayer(item, item.server || 'vidlink'); }}>
                           <div style={{ aspectRatio: '16/9', overflow: 'hidden', borderRadius: '16px', position: 'relative', background: '#111' }}>
                              <img src={item.backdrop || item.image} alt={item.title} style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: 0.8 }} loading="lazy" />
                              <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(0,0,0,0.9) 0%, transparent 60%)' }} />
                              <div style={{ position: 'absolute', bottom: '16px', left: '16px', right: '16px' }}>
                                 <h4 style={{ color: '#fff', fontSize: '15px', fontWeight: 700, margin: '0 0 6px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.title}</h4>
                                 <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                    <span style={{ color: '#e50914', fontSize: '11px', fontWeight: 900, letterSpacing: '0.5px' }}>RESUME</span>
                                    <span style={{ color: '#a1a1aa', fontSize: '11px' }}>{item.type === 'Series' ? `S${item.season} E${item.episode}` : item.year}</span>
                                 </div>
                              </div>
                              <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)' }}>
                                 <div style={{ width: '48px', height: '48px', borderRadius: '50%', background: 'rgba(229,9,20,0.95)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 8px 24px rgba(0,0,0,0.5)', border: '1px solid rgba(255,255,255,0.2)' }}>
                                    <Play size={20} fill="white" style={{ marginLeft: '2px' }} />
                                 </div>
                              </div>
                              <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: '4px', background: 'rgba(255,255,255,0.1)' }}>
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
            <div className="home-scroll-premium" style={{ display: 'flex', overflowX: 'auto' }}>
               {trendingMovies.map(show => (
                  <MovieCard key={show.id} show={show} navigate={navigate} />
               ))}
            </div>

            {/* Popular Series */}
            <h2 className="section-label-premium">POPULAR SERIES</h2>
            <div className="home-scroll-premium" style={{ display: 'flex', overflowX: 'auto' }}>
               {trendingSeries.map(show => (
                  <MovieCard key={show.id} show={show} navigate={navigate} />
               ))}
            </div>

            {/* Top Picks */}
            <h2 className="section-label-premium">TOP PICKS FOR YOU</h2>
            <div className="home-scroll-premium" style={{ display: 'flex', overflowX: 'auto', paddingBottom: '60px' }}>
               {critical.map(show => (
                  <BannerCard key={show.id} show={show} navigate={navigate} />
               ))}
            </div>
         </div>

         {/* ── Video Player Portal ─────────────────────────────────── */}
         {(playerUrl || playerState === 'opening' || playerState === 'closing') && createPortal(
            <div
               className={playerState === 'closing' ? 'animate-player-close' : 'animate-player-in'}
               style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 1000000, background: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}
            >
               {playerState === 'opening' && !playerUrl && (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '20px' }}>
                     <BingoLogo size={48} fontSize={32} />
                     <div style={{ width: '40px', height: '40px', borderRadius: '50%', border: '3px solid rgba(255,255,255,0.1)', borderTop: '3px solid #e50914', animation: 'spin 0.9s linear infinite' }} />
                     <p style={{ color: '#555', fontSize: '14px', letterSpacing: '2px', fontFamily: 'Outfit,sans-serif' }}>STARTING PREMIUM PLAYER</p>
                  </div>
               )}
               {playerUrl && (
                  <iframe
                     key={playerUrl}
                     src={playerUrl}
                     allowFullScreen
                     allow="autoplay; fullscreen; picture-in-picture"
                     referrerPolicy="no-referrer"
                     style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 'none', background: '#000', overflow: 'hidden', display: 'block' }}
                     scrolling="no"
                     title="Video Player"
                  />
               )}
               <button
                  onClick={closePlayer}
                  style={{ position: 'absolute', top: '30px', right: '30px', background: 'rgba(0,0,0,0.5)', border: 'none', borderRadius: '50%', width: '50px', height: '50px', color: '#fff', cursor: 'pointer', zIndex: 1000001, backdropFilter: 'blur(10px)' }}
               >
                  <X size={28} />
               </button>
            </div>,
            document.body
         )}
      </PullToRefresh>
   );
}
