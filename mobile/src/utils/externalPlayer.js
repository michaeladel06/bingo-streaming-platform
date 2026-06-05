import { Capacitor } from '@capacitor/core'
import { Browser } from '@capacitor/browser'
import { NativePlayer } from './nativePlayer'

export async function isVlcInstalled() {
  if (!Capacitor.isNativePlatform()) return false
  try {
    const result = await NativePlayer.isAppInstalled({ package: 'org.videolan.vlc' })
    return result.installed
  } catch (e) {
    console.error('isVlcInstalled failed:', e)
    return false
  }
}

export async function openInVlc(url) {
  if (!Capacitor.isNativePlatform()) {
    window.open(url, '_system')
    return
  }
  await NativePlayer.launchExternal({ url, package: 'org.videolan.vlc' })
}

export async function openInBrowser(url) {
  if (Capacitor.isNativePlatform()) {
    await Browser.open({ url })
  } else {
    window.open(url, '_blank')
  }
}

export async function openInVlcOrStore(url) {
  const installed = await isVlcInstalled()
  if (installed) {
    await openInVlc(url)
  } else {
    if (Capacitor.isNativePlatform()) {
      await NativePlayer.launchExternal({
        url: 'market://details?id=org.videolan.vlc',
        package: 'com.android.vending'
      }).catch(() => {
        openInBrowser('https://play.google.com/store/apps/details?id=org.videolan.vlc')
      })
    } else {
      openInBrowser('https://play.google.com/store/apps/details?id=org.videolan.vlc')
    }
  }
}

export async function handleVideoAction(url, action) {
  switch (action) {
    case 'vlc':
      return openInVlcOrStore(url)
    case 'browser':
      return openInBrowser(url)
    default:
      throw new Error('Unknown action: ' + action)
  }
}
