import { Capacitor } from '@capacitor/core';

/**
 * Clean architectural abstraction for Stream API.
 * Layer 1: API Fetch Layer
 * Layer 2: Stream Extraction Layer
 */
export class VidSrcApi {
    static async getStream(imdbId, type, season = 1, episode = 1) {
        // Stream Extraction Layer
        const baseUrl = type === 'Series' 
            ? `https://vidsrc-embed.ru/embed/tv?imdb=${imdbId}&season=${season}&episode=${episode}`
            : `https://vidsrc-embed.ru/embed/movie?imdb=${imdbId}`;
            
        console.log('[VidSrcApi] Fetching stream logic for:', baseUrl);
        
        if (Capacitor.isNativePlatform()) {
            const { Extractor } = Capacitor.Plugins;
            if (!Extractor) throw new Error("Extractor plugin missing");
            console.log('[VidSrcApi] Using Native HTTPS Extraction Layer');
            const result = await Extractor.extractStream({ url: baseUrl });
            return result.url;
        } else {
            // Web fallback: cannot extract directly due to CORS, return embed URL
            return baseUrl;
        }
    }
}
