import React, { useState, useEffect } from 'react';
import { Minus, Square, Copy, X } from 'lucide-react';
import { Link } from 'react-router-dom';

const isElectron = navigator.userAgent.toLowerCase().includes('electron');
const ipcRenderer = isElectron ? window.require('electron').ipcRenderer : null;

export default function TitleBar() {
  const [isMaximized, setIsMaximized] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    if (!ipcRenderer) return;

    const handleStateChange = (event, state) => {
      if (state === 'maximized') setIsMaximized(true);
      if (state === 'restored') setIsMaximized(false);
      if (state === 'fullscreen-enter') setIsFullscreen(true);
      if (state === 'fullscreen-exit') setIsFullscreen(false);
    };

    ipcRenderer.on('window-state-change', handleStateChange);
    return () => {
      ipcRenderer.removeListener('window-state-change', handleStateChange);
    };
  }, []);

  if (!isElectron || isFullscreen) return null;

  return (
    <div className="title-bar" style={{
      height: '40px',
      background: 'transparent',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '0 16px',
      zIndex: 10000,
      userSelect: 'none',
      borderBottom: 'none',
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      pointerEvents: 'auto',
      WebkitAppRegion: 'drag'
    }}>
      <div style={{ flex: 1, pointerEvents: 'none', WebkitAppRegion: 'drag' }}></div>

      <div style={{ display: 'flex', pointerEvents: 'auto', WebkitAppRegion: 'no-drag' }}>
        <button
          onClick={() => ipcRenderer.send('window-minimize')}
          className="title-bar-btn"
          title="Minimize"
        >
          <Minus size={14} />
        </button>
        <button
          onClick={() => ipcRenderer.send('window-maximize')}
          className="title-bar-btn"
          title={isMaximized ? "Restore" : "Maximize"}
        >
          {isMaximized ? <Copy size={12} /> : <Square size={12} />}
        </button>
        <button
          onClick={() => ipcRenderer.send('window-close')}
          className="title-bar-btn close"
          title="Close"
        >
          <X size={14} />
        </button>
      </div>

      <style>{`
        .title-bar-btn {
          background: transparent;
          border: none;
          color: #888;
          width: 46px;
          height: 40px;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: all 0.2s;
          -webkit-app-region: no-drag;
        }
        .title-bar-btn:hover {
          background: rgba(255,255,255,0.1);
          color: #fff;
        }
        .title-bar-btn.close:hover {
          background: #e81123;
          color: #fff;
        }
      `}</style>
    </div>
  );
}
