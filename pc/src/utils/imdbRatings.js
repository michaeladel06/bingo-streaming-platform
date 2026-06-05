export const OMDB_API_KEY = '5d5d7515';

export const getCache = (key) => {
    try { return JSON.parse(localStorage.getItem(`imdb_${key}`)); } catch (e) { return null; }
};

const setCache = (key, value) => {
    try { localStorage.setItem(`imdb_${key}`, JSON.stringify(value)); } catch (e) {}
};

export const fetchImdbRating = async (title, year, type) => {
    if (!title) return null;
    const cacheKey = `${title}-${year}-${type}`;
    const cached = getCache(cacheKey);
    if (cached !== null) return cached;

    try {
        const typeParam = type === 'series' || type === 'tv' ? 'series' : 'movie';
        let url = `https://www.omdbapi.com/?t=${encodeURIComponent(title)}&apikey=${OMDB_API_KEY}&type=${typeParam}`;
        if (year) url += `&y=${year}`;
        
        const res = await fetch(url);
        const data = await res.json();
        
        if (data && data.imdbRating && data.imdbRating !== 'N/A') {
            const rating = parseFloat(data.imdbRating);
            setCache(cacheKey, rating);
            return rating;
        }
    } catch (e) {
        console.error("Failed to fetch IMDb rating for", title, e);
    }
    
    setCache(cacheKey, 0); // cache 0 to prevent re-fetching failures
    return 0;
};
