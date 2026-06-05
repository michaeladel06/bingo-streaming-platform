import { registerPlugin, Capacitor } from '@capacitor/core';

// Reference our native custom StartIoAd Capacitor plugin
const StartIoAd = registerPlugin('StartIoAd');

export const initializeAdMob = async () => {
  console.log('[Ad] Start.io SDK initialized natively.');
};

// Placeholder video ad URL for web/development testing
export const VIDEO_AD_URL = 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4';

/**
 * Invokes the native Start.io SDK to show a rewarded video ad inside the native app.
 * Falls back to a simulated completed callback on web previews.
 * @param {Function} onCompleted Callback when ad completes.
 */
export const showInterstitialAd = async (onCompleted) => {
  if (!Capacitor.isNativePlatform()) {
    console.log('[Ad] Web preview: completed simulated ad.');
    if (onCompleted) {
      onCompleted(true);
    }
    return;
  }

  console.log('[Ad] Requesting native Start.io Rewarded Video ad...');
  try {
    const res = await StartIoAd.showAd();
    console.log('[Ad] Start.io ad response:', res);
    if (onCompleted) {
      onCompleted(res && res.completed);
    }
  } catch (err) {
    console.warn('[Ad] Start.io Ad display failed, using fallback:', err);
    if (onCompleted) {
      onCompleted(true); // Fallback: let them play anyway
    }
  }
};

export const showRewardedAd = showInterstitialAd;
