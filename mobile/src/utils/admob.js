import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';

const ADSTERRA_LINK = 'https://www.effectivecpmnetwork.com/uf992mnkm?key=b50eeb4380933ef556349bae3e2d60e2';

export const initializeAdMob = async () => {
  console.log('[Ad] Adsterra Direct Link initialized.');
};

// Placeholder video ad URL for web/development testing
export const VIDEO_AD_URL = 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4';

/**
 * Invokes Adsterra Direct Link via capacitor-browser on mobile, window.open on web.
 * @param {Function} onCompleted Callback when ad completes.
 */
export const showInterstitialAd = async (onCompleted) => {
  console.log('[Ad] Triggering Adsterra ad...');
  try {
    if (Capacitor.isNativePlatform()) {
      await Browser.open({ url: ADSTERRA_LINK });
    } else {
      window.open(ADSTERRA_LINK, '_blank');
    }
  } catch (err) {
    console.error('[Ad] Failed to open Adsterra link:', err);
  } finally {
    // Adsterra direct links do not have completion callbacks,
    // so we trigger the callback immediately so playback can proceed.
    if (onCompleted) onCompleted(true);
  }
};

export const showRewardedAd = showInterstitialAd;
