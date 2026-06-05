import React from 'react'
import { createPortal } from 'react-dom'
import { Play, Download, Film, Globe, X } from 'lucide-react'
import { Capacitor } from '@capacitor/core'
import { isVlcInstalled, handleVideoAction } from '../utils/externalPlayer'

export default function PlaybackOptionsModal({ url, title, onPlayInternal, onDownload, onClose }) {
  const [vlcAvailable, setVlcAvailable] = React.useState(false)
  const [vlcChecking, setVlcChecking] = React.useState(true)
  const [launching, setLaunching] = React.useState(null)

  React.useEffect(() => {
    isVlcInstalled().then(v => {
      setVlcAvailable(v)
      setVlcChecking(false)
    })
  }, [])

  const handleAction = async (action) => {
    if (launching) return
    setLaunching(action)
    try {
      if (action === 'internal') {
        onPlayInternal && onPlayInternal()
      } else if (action === 'download') {
        onDownload && onDownload()
      } else {
        await handleVideoAction(url, action)
      }
    } catch (e) {
      console.error('Playback action failed:', e)
    }
    setLaunching(null)
    onClose()
  }

  const OptionButton = ({ icon, label, sublabel, action, disabled, loading }) => (
    <button
      onClick={() => handleAction(action)}
      disabled={disabled || launching}
      style={{
        display: 'flex', alignItems: 'center', gap: '16px', width: '100%', padding: '18px 20px',
        borderRadius: '16px', background: launching === action ? 'rgba(229,9,20,0.15)' : 'rgba(255,255,255,0.03)',
        border: launching === action ? '1px solid rgba(229,9,20,0.3)' : '1px solid rgba(255,255,255,0.05)',
        color: '#fff', cursor: disabled ? 'not-allowed' : 'pointer', textAlign: 'left',
        opacity: disabled ? 0.4 : 1, transition: 'all 0.2s',
        fontSize: '15px', fontWeight: 600,
      }}
    >
      <div style={{
        width: '44px', height: '44px', borderRadius: '12px', display: 'flex', alignItems: 'center',
        justifyContent: 'center', flexShrink: 0,
        background: action === 'internal' ? '#22c55e' : action === 'download' ? '#e50914' : action === 'vlc' ? '#ff7f00' : '#3b82f6',
        opacity: disabled ? 0.5 : 1
      }}>
        {loading ? <div className="spinner-small" style={{ width: '20px', height: '20px' }} /> : icon}
      </div>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: '15px', fontWeight: 700 }}>{label}</div>
        <div style={{ fontSize: '12px', color: '#71717a', fontWeight: 400, marginTop: '2px' }}>{sublabel}</div>
      </div>
    </button>
  )

  if (!url) return null

  return createPortal(
    <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget && !launching) onClose() }}>
      <div className="modal-content animate-modal" style={{
        maxWidth: '380px', padding: '32px 24px', borderRadius: '24px'
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
          <div>
            <h3 style={{ fontSize: '20px', fontWeight: 800, color: '#fff', margin: 0, fontFamily: 'Outfit' }}>Playback</h3>
            <p style={{ fontSize: '13px', color: '#71717a', margin: '4px 0 0' }}>{title}</p>
          </div>
          <button onClick={onClose} style={{ background: 'rgba(255,255,255,0.05)', border: 'none', borderRadius: '50%', width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', cursor: 'pointer' }}>
            <X size={20} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <OptionButton
            icon={<Play size={20} fill="white" />}
            label="Play in App"
            sublabel="Stream online with full controls"
            action="internal"
          />
          <OptionButton
            icon={<Download size={20} />}
            label="Download Offline"
            sublabel="Save to device for offline playback"
            action="download"
          />
          <OptionButton
            icon={<Film size={20} />}
            label={vlcChecking ? 'Checking...' : vlcAvailable ? 'Open in VLC' : 'Install VLC'}
            sublabel={vlcChecking ? '' : vlcAvailable ? 'Stream with VLC media player' : 'Get VLC from Play Store'}
            action="vlc"
            disabled={vlcChecking}
            loading={vlcChecking}
          />
          <OptionButton
            icon={<Globe size={20} />}
            label="Open in Browser"
            sublabel="Stream using device browser"
            action="browser"
          />
        </div>

        <button
          onClick={onClose}
          style={{
            width: '100%', padding: '14px', borderRadius: '14px', marginTop: '16px',
            background: 'rgba(255,255,255,0.05)', color: '#71717a', border: 'none',
            fontWeight: 700, fontSize: '14px', cursor: 'pointer'
          }}
        >Cancel</button>
      </div>
    </div>,
    document.getElementById('mobile-frame') || document.body
  )
}
