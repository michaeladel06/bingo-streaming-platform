import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Search, X, SlidersHorizontal, ChevronDown, Award, ChevronUp, Filter, Play } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import ImdbRating from '../components/ImdbRating';
import { persistentCache, useScrollRestore } from '../utils/performance';

// ─── Constants ────────────────────────────────────────────────────────────────
const ALL_GENRES = ['Action', 'Adventure', 'Animation', 'Comedy', 'Crime', 'Documentary',
  'Drama', 'Fantasy', 'Horror', 'Mystery', 'Romance', 'Sci-Fi', 'Thriller', 'Western'];
const CACHE_TTL = 5 * 60 * 1000;

function levenshtein(a, b) {
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  const matrix = [];
  for (let i = 0; i <= b.length; i++) matrix[i] = [i];
  for (let j = 0; j <= a.length; j++) matrix[0][j] = j;
  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }
  return matrix[b.length][a.length];
}

function scoreResult(item, term) {
  const title = item.title.toLowerCase();
  let score = 0;

  // Exact or very close matches
  if (title === term) score += 5000;
  else if (title.startsWith(term)) score += 3000;
  else if (title.includes(' ' + term)) score += 1000;
  else if (title.includes(term)) score += 500;

  // Word-level fuzzy matching
  const termWords = term.split(' ').filter(w => w.length > 0);
  const titleWords = title.split(' ');

  termWords.forEach(tw => {
    let bestWordScore = 0;
    titleWords.forEach(w => {
      if (w === tw) bestWordScore = Math.max(bestWordScore, 200);
      else if (w.startsWith(tw)) bestWordScore = Math.max(bestWordScore, 100);
      else if (w.includes(tw)) bestWordScore = Math.max(bestWordScore, 50);
      else {
        const dist = levenshtein(w, tw);
        // More forgiving fuzzy match for typos
        if (dist <= 3 && tw.length >= 3) {
          bestWordScore = Math.max(bestWordScore, 80 - (dist * 20));
        }
      }
    });
    score += bestWordScore;
  });

  // Overall phrase fuzzy matching (Levenshtein Distance)
  const fullDist = levenshtein(title, term);
  if (fullDist <= 5 && term.length > 3) {
    score += Math.max(0, 200 - (fullDist * 30));
  }

  // Boost by rating and year to prioritize high-quality, newer content
  score += (item.rating || 0) * 20;
  const yearNum = parseInt(item.year) || 0;
  if (yearNum > 2000) {
    score += (yearNum - 2000) * 2; // slight boost for newer movies
  }
  score += (item.popularity || 0) * 0.5; // Use TMDB popularity if available

  return score;
}

const memCache = new Map();

function getCache(key) {
  if (memCache.has(key)) {
    const { data, ts } = memCache.get(key);
    if (Date.now() - ts < CACHE_TTL) return data;
    memCache.delete(key);
  }
  return null;
}

function setCache(key, data) {
  memCache.set(key, { data, ts: Date.now() });
}

const SkeletonCard = () => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
    <div style={{
      width: '100%', aspectRatio: '2/3', borderRadius: '12px', background: '#1a1a1a',
      animation: 'pulse 1.5s infinite ease-in-out'
    }} />
    <div style={{ height: '12px', borderRadius: '4px', background: '#1a1a1a', width: '70%', animation: 'pulse 1.5s infinite ease-in-out' }} />
  </div>
);

export default function SearchPage() {
  const [query, setQuery] = useState(() => persistentCache.get('search_state')?.query || '');
  const [results, setResults] = useState(() => persistentCache.get('search_state')?.results || []);
  const [loading, setLoading] = useState(false);
  const [showFilters, setShowFilters] = useState(() => persistentCache.get('search_state')?.showFilters || false);
  const [typeFilter, setTypeFilter] = useState(() => persistentCache.get('search_state')?.typeFilter || 'All');
  const [selectedGenres, setSelectedGenres] = useState(() => persistentCache.get('search_state')?.selectedGenres || []);
  const [minRating, setMinRating] = useState(() => persistentCache.get('search_state')?.minRating || 0);

  useEffect(() => {
    persistentCache.set('search_state', {
      query, results, showFilters, typeFilter, selectedGenres, minRating
    });
  }, [query, results, showFilters, typeFilter, selectedGenres, minRating]);

  const abortRef = useRef(null);
  const navigate = useNavigate();
  const scrollRef = useRef(null);
  useScrollRestore('search_screen', scrollRef);

  const hasFilters = selectedGenres.length > 0 || minRating > 0 || typeFilter !== 'All';

  const cacheKey = useCallback(() => {
    return [query.trim().toLowerCase(), typeFilter, selectedGenres.join(','), minRating].join('|');
  }, [query, typeFilter, selectedGenres, minRating]);

  useEffect(() => {
    const term = query.trim().toLowerCase();
    if (!term) { setResults([]); setLoading(false); return; }

    const key = cacheKey();
    const cached = getCache(key);
    
    if (cached) { 
      if (abortRef.current) abortRef.current.abort();
      setResults(cached); 
      setLoading(false);
      return; 
    }

    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);

    const TMDB_TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJhdWQiOiIwMDA5ZmMwNzFkNjQ4ZjBiZGRhNDU4NzMwNzE4MTRiYiIsIm5iZiI6MTc3NTA3MTIxOS4wMSwic3ViIjoiNjljZDZmZjNlOGI0MGNiMTMyNmRmNDBhIiwic2NvcGVzIjpbImFwaV9yZWFkIl0sInZlcnNpb24iOjF9.RgX4r8PUdfh67RVaPvAnUxPGcDUDONCRDIeeuvx7m7A';

    const fetchResults = async () => {
      try {
        const tmdbRes = await fetch(
          `https://api.themoviedb.org/3/search/multi?query=${encodeURIComponent(term)}&include_adult=false&page=1`,
          {
            signal: controller.signal,
            headers: { Authorization: `Bearer ${TMDB_TOKEN}` }
          }
        ).then(r => r.json());

        if (controller.signal.aborted) return;

        const GENRE_MAP = {
          28: "action", 12: "adventure", 16: "animation", 35: "comedy", 80: "crime",
          99: "documentary", 18: "drama", 10751: "family", 14: "fantasy", 36: "history",
          27: "horror", 10402: "music", 9648: "mystery", 10749: "romance", 878: "science fiction",
          10770: "tv movie", 53: "thriller", 10752: "war", 37: "western",
          10759: "action", 10762: "kids", 10763: "news", 10764: "reality",
          10765: "sci-fi", 10766: "soap", 10767: "talk", 10768: "war"
        };

        let combined = [];

        (tmdbRes.results || []).forEach(r => {
          if (r.media_type === 'movie' || r.media_type === 'tv') {
            const id = 'tm' + r.id; // Unified TMDB prefix
            combined.push({
              id,
              type: r.media_type === 'movie' ? 'Movie' : 'Series',
              title: r.title || r.name,
              year: (r.release_date || r.first_air_date || '').substring(0, 4) || 'N/A',
              rating: r.vote_average || 0,
              popularity: r.popularity || 0,
              image: r.poster_path ? `https://image.tmdb.org/t/p/w500${r.poster_path}` : '',
              backdrop: r.backdrop_path ? `https://image.tmdb.org/t/p/w780${r.backdrop_path}` : '',
              genres: (r.genre_ids || []).map(gid => GENRE_MAP[gid]).filter(Boolean),
              overview: r.overview || ''
            });
          }
        });

        combined = combined.filter(x => x.image);

        if (typeFilter === 'Movies') combined = combined.filter(x => x.type === 'Movie');
        if (typeFilter === 'Series') combined = combined.filter(x => x.type === 'Series');

        if (selectedGenres.length > 0) {
          const lowerGenres = selectedGenres.map(g => g.toLowerCase());
          combined = combined.filter(x => lowerGenres.some(g => x.genres.includes(g)));
        }

        if (minRating > 0) combined = combined.filter(x => x.rating >= minRating);

        // Score results with advanced fuzzy matching (Levenshtein) using original user input
        combined.forEach(x => { x._score = scoreResult(x, term); });
        combined.sort((a, b) => b._score - a._score);

        setCache(key, combined);
        setResults(combined);
        setLoading(false);

      } catch (err) {
        if (err.name !== 'AbortError') setLoading(false);
      }
    };

    // Small debounce to avoid thrashing on fast typing
    const timeoutId = setTimeout(fetchResults, 300);

    return () => {
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [query, typeFilter, selectedGenres, minRating]);

  const toggleGenre = (g) => {
    setSelectedGenres(prev => prev.includes(g) ? prev.filter(x => x !== g) : [...prev, g]);
  };

  const topResult = results.length > 0 ? results[0] : null;
  const otherResults = results.length > 1 ? results.slice(1) : [];

  let suggestion = null;
  if (query && topResult && !loading) {
    const qLower = query.trim().toLowerCase();
    const tLower = topResult.title.toLowerCase();
    
    if (qLower.length >= 3 && qLower !== tLower) {
      if (!tLower.includes(qLower)) {
         const dist = levenshtein(qLower, tLower);
         const tWords = tLower.replace(/[^a-z0-9 ]/g, '').split(/\s+/);
         const qWords = qLower.replace(/[^a-z0-9 ]/g, '').split(/\s+/);
         
         let bestWordDist = Infinity;
         qWords.forEach(qw => {
             tWords.forEach(tw => {
                 bestWordDist = Math.min(bestWordDist, levenshtein(qw, tw));
             });
         });
         
         if ((bestWordDist > 0 && bestWordDist <= 2) || (dist > 0 && dist <= 5)) {
             suggestion = topResult.title;
         }
      }
    }
  }

  return (
    <div className="screen search-page" ref={scrollRef} style={{ background: '#000', height: '100%', overflowY: 'auto', paddingBottom: '120px' }}>
      <style>{`
        @keyframes pulse { 0% { opacity: 0.5; } 50% { opacity: 1; } 100% { opacity: 0.5; } }
        .search-container { position: sticky; top: 0; z-index: 100; background: rgba(0,0,0,0.85); backdrop-filter: blur(24px); padding: 16px 16px 20px; border-bottom: 1px solid rgba(255,255,255,0.05); }
        .search-input-wrap { display: flex; align-items: center; background: rgba(255,255,255,0.08); border-radius: 16px; padding: 14px 18px; gap: 12px; border: 1px solid rgba(255,255,255,0.05); transition: all 0.3s ease; box-shadow: 0 4px 20px rgba(0,0,0,0.2); }
        .search-input-wrap:focus-within { background: rgba(255,255,255,0.12); border-color: rgba(255,255,255,0.2); box-shadow: 0 8px 32px rgba(229,9,20,0.15); }
        .search-input-wrap input { background: none; border: none; color: #fff; flex: 1; outline: none; font-size: 17px; font-weight: 500; font-family: 'Outfit', sans-serif; }
        .search-input-wrap input::placeholder { color: #71717a; }
        
        .filter-pill { 
          padding: 8px 20px; 
          border-radius: 20px; 
          font-size: 14px; 
          font-weight: 600; 
          cursor: pointer; 
          transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1); 
          border: 1px solid transparent; 
          font-family: 'Outfit', sans-serif;
          white-space: nowrap;
        }
        .filter-pill.active { 
          background: #e50914; 
          color: #fff; 
          box-shadow: 0 4px 16px rgba(229, 9, 20, 0.3);
        }
        .filter-pill.inactive { 
          background: rgba(255,255,255,0.05); 
          color: #a1a1aa; 
          border-color: rgba(255,255,255,0.05);
        }
        .filter-pill.inactive:hover { background: rgba(255,255,255,0.1); color: #fff; }

        .results-grid { 
          display: grid; 
          grid-template-columns: repeat(3, minmax(0, 1fr)); 
          gap: 12px; 
          padding: 0 16px 16px; 
          box-sizing: border-box; 
          width: 100%;
        }
        .search-card { 
          display: flex; 
          flex-direction: column; 
          animation: fadeIn 0.5s cubic-bezier(0.4, 0, 0.2, 1) forwards; 
          cursor: pointer; 
          min-width: 0;
          overflow: hidden;
          transition: transform 0.2s ease;
        }
        .search-card:active { transform: scale(0.96); }
        
        .top-result-card {
          position: relative;
          background: rgba(255,255,255,0.03);
          border-radius: 20px;
          overflow: hidden;
          margin: 0 16px 24px;
          border: 1px solid rgba(255,255,255,0.08);
          animation: slideDown 0.6s cubic-bezier(0.16, 1, 0.3, 1) forwards;
          cursor: pointer;
          transition: all 0.3s ease;
        }
        .top-result-card:active { transform: scale(0.98); }
        .top-result-backdrop {
          position: absolute;
          top: 0; left: 0; right: 0; height: 100%;
          background-size: cover;
          background-position: center;
          opacity: 0.15;
          mask-image: linear-gradient(to bottom, black 0%, transparent 100%);
          -webkit-mask-image: linear-gradient(to bottom, black 0%, transparent 100%);
        }

        @keyframes fadeIn { from { opacity: 0; transform: translateY(15px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes slideDown { from { opacity: 0; transform: translateY(-20px); } to { opacity: 1; transform: translateY(0); } }
      `}</style>

      <div className="search-container">
        <div className="search-input-wrap">
          <Search size={22} color={query ? "#fff" : "#71717a"} style={{ transition: 'color 0.3s ease' }} />
          <input
            type="text"
            placeholder="Movies, shows, or actors..."
            value={query}
            onChange={e => setQuery(e.target.value)}
            autoFocus
          />
          {query && <X size={20} color="#a1a1aa" onClick={() => setQuery('')} style={{ cursor: 'pointer' }} />}
          <div style={{ width: '1px', height: '24px', background: 'rgba(255,255,255,0.1)', margin: '0 4px' }} />
          <Filter
            size={22}
            color={hasFilters ? "#e50914" : "#a1a1aa"}
            onClick={() => setShowFilters(!showFilters)}
            style={{ cursor: 'pointer' }}
          />
        </div>

        <div style={{ display: 'flex', gap: '10px', marginTop: '20px', overflowX: 'auto', scrollbarWidth: 'none' }}>
          {['All', 'Movies', 'Series'].map(tab => (
            <button
              key={tab}
              className={`filter-pill ${typeFilter === tab ? 'active' : 'inactive'}`}
              onClick={() => setTypeFilter(tab)}
            >
              {tab}
            </button>
          ))}
        </div>

        {showFilters && (
          <div style={{ marginTop: '20px', display: 'flex', flexDirection: 'column', gap: '16px', animation: 'fadeIn 0.3s ease' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
              {ALL_GENRES.map(g => (
                <button
                  key={g}
                  className={`filter-pill ${selectedGenres.includes(g) ? 'active' : 'inactive'}`}
                  onClick={() => toggleGenre(g)}
                  style={{ fontSize: '12px', padding: '6px 14px' }}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div style={{ paddingTop: '16px' }}>
        {suggestion && (
          <div style={{ padding: '0 16px 12px', animation: 'fadeIn 0.3s ease' }}>
            <span style={{ color: '#a1a1aa', fontSize: '15px' }}>Did you mean </span>
            <button 
              onClick={() => setQuery(suggestion)}
              style={{ background: 'none', border: 'none', color: '#e50914', fontSize: '16px', fontWeight: '700', cursor: 'pointer', padding: 0, textDecoration: 'underline' }}
            >
              "{suggestion}"
            </button>
            <span style={{ color: '#a1a1aa', fontSize: '15px' }}>?</span>
          </div>
        )}

        {loading ? (
          <div className="results-grid">
            {Array.from({ length: 12 }).map((_, i) => <SkeletonCard key={i} />)}
          </div>
        ) : query && topResult ? (
          <>
            <h3 style={{ fontSize: '20px', fontWeight: '800', color: '#fff', margin: '0 16px 16px', letterSpacing: '-0.5px' }}>Top Result</h3>
            
            <div 
              className="top-result-card"
              onClick={() => navigate(`/detail/${topResult.id}?type=${topResult.type === 'Series' ? 'tv' : 'movie'}`)}
            >
              {topResult.backdrop && (
                <div className="top-result-backdrop" style={{ backgroundImage: `url(${topResult.backdrop})` }} />
              )}
              <div style={{ position: 'relative', display: 'flex', gap: '16px', padding: '16px', alignItems: 'center' }}>
                <img src={topResult.image} style={{ width: '100px', height: '150px', borderRadius: '12px', objectFit: 'cover', boxShadow: '0 8px 24px rgba(0,0,0,0.5)' }} />
                <div style={{ flex: 1 }}>
                  <h4 style={{ fontSize: '24px', fontWeight: '800', color: '#fff', marginBottom: '6px', lineHeight: '1.2', letterSpacing: '-0.5px' }}>{topResult.title}</h4>
                  
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: '#a1a1aa', marginBottom: '10px', fontWeight: '600' }}>
                    <span style={{ color: '#e50914', background: 'rgba(229,9,20,0.1)', padding: '2px 8px', borderRadius: '6px' }}>{topResult.type.toUpperCase()}</span>
                    <span>{topResult.year}</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: '#F5C518' }}>
                        <Award size={12} fill="currentColor" />
                        <ImdbRating 
                            title={topResult.title} 
                            year={topResult.year === 'N/A' ? null : topResult.year} 
                            type={topResult.type} 
                            fallback={topResult.rating} 
                        />
                      </div>
                  </div>
                  
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '12px' }}>
                    {topResult.genres.slice(0, 3).map(g => (
                      <span key={g} style={{ background: 'rgba(255,255,255,0.08)', padding: '4px 10px', borderRadius: '6px', fontSize: '11px', color: '#e4e4e7', fontWeight: '500' }}>{g}</span>
                    ))}
                  </div>

                  {topResult.overview && (
                     <p style={{ fontSize: '12px', color: '#a1a1aa', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', lineHeight: '1.4' }}>
                       {topResult.overview}
                     </p>
                  )}
                </div>
              </div>
            </div>

            {otherResults.length > 0 && (
              <>
                <h3 style={{ fontSize: '18px', fontWeight: '700', color: '#e4e4e7', margin: '16px 16px 12px', letterSpacing: '-0.5px' }}>More to Explore</h3>
                <div className="results-grid">
                  {otherResults.map((item, i) => (
                    <div key={item.id} className="search-card" style={{ animationDelay: `${i * 0.05}s` }} onClick={() => navigate(`/detail/${item.id}?type=${item.type === 'Series' ? 'tv' : 'movie'}`)}>
                      <div style={{ position: 'relative', aspectRatio: '2/3', borderRadius: '12px', overflow: 'hidden', background: '#1a1a1a', marginBottom: '10px' }}>
                        <img src={item.image} alt={item.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} loading="lazy" />
                        <div style={{ position: 'absolute', top: '8px', right: '8px', background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)', padding: '3px 8px', borderRadius: '6px', display: 'flex', alignItems: 'center', gap: '4px', border: '1px solid rgba(255,255,255,0.1)' }}>
                          <ImdbRating 
                              title={item.title} 
                              year={item.year === 'N/A' ? null : item.year} 
                              type={item.type} 
                              fallback={item.rating} 
                              style={{ fontSize: '11px', fontWeight: 800, color: '#F5C518' }}
                          />
                        </div>
                      </div>
                      <div style={{ padding: '0 4px' }}>
                        <h4 style={{ fontSize: '13px', fontWeight: 700, color: '#fff', margin: '0 0 4px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', letterSpacing: '-0.2px' }}>{item.title}</h4>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontSize: '11px', color: '#a1a1aa', fontWeight: '500' }}>{item.year}</span>
                          <span style={{ fontSize: '10px', color: '#e50914', fontWeight: 800, background: 'rgba(229,9,20,0.1)', padding: '2px 6px', borderRadius: '4px' }}>{item.type === 'Series' ? 'TV' : 'FILM'}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </>
        ) : query ? (
          <div style={{ padding: '80px 24px', textAlign: 'center', animation: 'fadeIn 0.3s ease' }}>
            <Search size={48} color="#27272a" style={{ margin: '0 auto 16px' }} />
            <h3 style={{ fontSize: '20px', color: '#fff', fontWeight: '700', marginBottom: '8px' }}>No results found</h3>
            <p style={{ fontSize: '15px', color: '#71717a' }}>We couldn't find anything matching "{query}". Try searching for something else.</p>
          </div>
        ) : (
          <div style={{ padding: '80px 24px', textAlign: 'center', animation: 'fadeIn 0.3s ease' }}>
            <Search size={56} color="#27272a" style={{ margin: '0 auto 20px' }} />
            <h3 style={{ fontSize: '22px', color: '#fff', fontWeight: '800', marginBottom: '12px', letterSpacing: '-0.5px' }}>Find your next favorite</h3>
            <p style={{ fontSize: '16px', color: '#a1a1aa', lineHeight: '1.5' }}>Search for movies, TV shows, actors, and genres.</p>
          </div>
        )}
      </div>
    </div>
  );
}
