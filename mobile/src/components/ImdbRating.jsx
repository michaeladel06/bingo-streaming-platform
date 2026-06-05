import React, { useEffect, useState } from 'react';
import { fetchImdbRating, getCache } from '../utils/imdbRatings';

export default function ImdbRating({ title, year, type, fallback, style, className, withBadge }) {
    const cacheKey = title ? `${title}-${year}-${type}` : null;

    const [prevCacheKey, setPrevCacheKey] = useState(cacheKey);
    const [rating, setRating] = useState(() => cacheKey ? getCache(cacheKey) : null);
    const [loading, setLoading] = useState(() => getCache(cacheKey) === null);

    if (cacheKey !== prevCacheKey) {
        setPrevCacheKey(cacheKey);
        const c = cacheKey ? getCache(cacheKey) : null;
        setRating(c);
        setLoading(c === null);
    }

    useEffect(() => {
        if (!title) return;
        if (rating !== null && !loading) return; // already loaded from cache synchronously

        let isMounted = true;
        const load = async () => {
            const res = await fetchImdbRating(title, year, type);
            if (isMounted) {
                setRating(res);
                setLoading(false);
            }
        };
        load();
        return () => { isMounted = false; };
    }, [title, year, type, rating, loading]);

    const hasImdb = rating && rating > 0;
    const displayRating = hasImdb ? rating.toFixed(1) : (fallback && fallback > 0 ? fallback.toFixed(1) : 'N/A');

    const renderContent = () => {
        if (loading) return <span className={className} style={{ ...style, opacity: 0.5 }}>...</span>;
        return <span className={className} style={style}>{displayRating}</span>;
    };

    if (withBadge) {
        return (
            <>
                <span className="badge-imdb">
                    IMDb
                </span>
                {renderContent()}
            </>
        );
    }

    return renderContent();
}
