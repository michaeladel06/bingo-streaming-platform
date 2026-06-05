import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Search, X, SlidersHorizontal, ChevronDown, Star, ChevronUp, Filter, Play } from 'lucide-react';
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
    <div className="pc-screen pc-search-page" ref={scrollRef}>
      
      {/* ── SEARCH HEADER ── */}
      <div className="pc-search-header">
        <div className="pc-search-bar">
          <Search size={28} color={query ? "#fff" : "#71717a"} />
          <input
            type="text"
            placeholder="Movies, shows, or actors..."
            value={query}
            onChange={e => setQuery(e.target.value)}
            autoFocus
          />
          {query && <X size={24} color="#a1a1aa" onClick={() => setQuery('')} className="pc-search-clear" />}
          <div className="pc-search-divider" />
          <button className={`pc-filter-btn ${showFilters ? 'active' : ''}`} onClick={() => setShowFilters(!showFilters)}>
            <Filter size={24} />
          </button>
        </div>

        <div className="pc-type-filters">
          {['All', 'Movies', 'Series'].map(tab => (
            <button
              key={tab}
              className={`pc-pill ${typeFilter === tab ? 'active' : ''}`}
              onClick={() => setTypeFilter(tab)}
            >
              {tab}
            </button>
          ))}
        </div>

        {showFilters && (
          <div className="pc-genre-filters animate-fade-in">
            {ALL_GENRES.map(g => (
              <button
                key={g}
                className={`pc-pill small ${selectedGenres.includes(g) ? 'active' : ''}`}
                onClick={() => toggleGenre(g)}
              >
                {g}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* ── SEARCH CONTENT ── */}
      <div className="pc-search-content">
        {suggestion && (
          <div className="pc-search-suggestion animate-fade-in">
            <span>Did you mean </span>
            <button onClick={() => setQuery(suggestion)}>"{suggestion}"</button>
            <span>?</span>
          </div>
        )}

        {loading ? (
          <div className="pc-results-grid">
            {Array.from({ length: 12 }).map((_, i) => <SkeletonCard key={i} />)}
          </div>
        ) : query && topResult ? (
          <div className="pc-search-split">
            
            <div className="pc-search-left">
              <h3 className="pc-section-title">Top Result</h3>
              <div 
                className="pc-top-result"
                onClick={() => navigate(`/detail/${topResult.id}?type=${topResult.type === 'Series' ? 'tv' : 'movie'}`)}
              >
                <div className="pc-top-result-img">
                  <img src={topResult.backdrop || topResult.image} alt={topResult.title} />
                  <div className="pc-top-result-overlay">
                    <Play size={48} fill="white" />
                  </div>
                </div>
                <div className="pc-top-result-info">
                  <h2>{topResult.title}</h2>
                  <div className="pc-top-result-meta">
                    <span className="pc-badge">{topResult.type.toUpperCase()}</span>
                    <span>{topResult.year}</span>
                    <div className="pc-rating">
                      <Star size={14} fill="#F5C518" color="#F5C518" />
                      <ImdbRating title={topResult.title} year={topResult.year === 'N/A' ? null : topResult.year} type={topResult.type} fallback={topResult.rating} />
                    </div>
                  </div>
                  <div className="pc-top-result-genres">
                    {topResult.genres.slice(0, 3).map(g => <span key={g}>{g}</span>)}
                  </div>
                  {topResult.overview && (
                    <p>{topResult.overview}</p>
                  )}
                </div>
              </div>
            </div>

            {otherResults.length > 0 && (
              <div className="pc-search-right">
                <h3 className="pc-section-title">More to Explore</h3>
                <div className="pc-results-grid">
                  {otherResults.map((item, i) => (
                    <div key={item.id} className="pc-movie-card" onClick={() => navigate(`/detail/${item.id}?type=${item.type === 'Series' ? 'tv' : 'movie'}`)}>
                      <div className="pc-card-img">
                        <img src={item.image} alt={item.title} loading="lazy" />
                        <div className="pc-card-overlay">
                          <Play fill="white" size={40} />
                        </div>
                        <div className="pc-card-rating">
                          <ImdbRating title={item.title} year={item.year === 'N/A' ? null : item.year} type={item.type} fallback={item.rating} />
                        </div>
                      </div>
                      <h4 className="pc-card-title">{item.title}</h4>
                      <div className="pc-card-meta">{item.year} • {item.type === 'Series' ? 'TV' : 'FILM'}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : query ? (
          <div className="pc-search-empty">
            <Search size={64} color="rgba(255,255,255,0.1)" />
            <h2>No results found</h2>
            <p>We couldn't find anything matching "{query}". Try another term.</p>
          </div>
        ) : (
          <div className="pc-search-empty">
            <Search size={80} color="rgba(255,255,255,0.05)" />
            <h2>Find your next favorite</h2>
            <p>Search for movies, TV shows, actors, and genres.</p>
          </div>
        )}
      </div>
    </div>
  );
}
