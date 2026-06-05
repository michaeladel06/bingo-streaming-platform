import React from 'react';
import { DownloadCloud, ArrowLeft, Search } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export default function DownloadsPage() {
  const navigate = useNavigate();

  return (
    <div className="screen library-page animate-fade-slide" style={{ background: '#000' }}>
      {/* Header */}
      <div style={{ padding: '60px 24px 20px', background: 'linear-gradient(to bottom, rgba(229, 9, 20, 0.08) 0%, transparent 100%)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '8px' }}>
              <DownloadCloud size={24} color="var(--accent)" />
              <h1 style={{ fontFamily: 'Outfit', fontSize: '32px', fontWeight: 800, color: '#fff' }}>Downloads</h1>
          </div>
          <p style={{color: '#71717a', fontSize: '14px', fontWeight: 500}}>Watch your content offline anywhere</p>
      </div>
      
      {/* Empty State */}
      <div style={{ padding: '40px 24px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '50vh' }}>
          <div style={{ 
              width: '100px', height: '100px', borderRadius: '40px', 
              background: 'rgba(255,255,255,0.03)', display: 'flex', 
              alignItems: 'center', justifyContent: 'center', marginBottom: '32px',
              border: '1px solid rgba(255,255,255,0.05)'
          }}>
              <DownloadCloud size={48} color="#3f3f46" strokeWidth={1.5} />
          </div>
          
          <h2 style={{ fontFamily: 'Outfit', fontSize: '22px', fontWeight: '700', color: '#fff', marginBottom: '12px' }}>No Downloads Yet</h2>
          <p style={{ textAlign: 'center', fontSize: '14px', color: '#71717a', maxWidth: '240px', lineHeight: 1.6, marginBottom: '40px' }}>
              Movies and series you download will appear here so you can watch them without internet!
          </p>
          
          <button 
            onClick={() => navigate('/')}
            style={{ 
                padding: '16px 32px', borderRadius: '16px',
                background: 'rgba(255,255,255,0.05)', color: '#fff', 
                border: '1px solid rgba(255,255,255,0.1)', fontWeight: 700,
                display: 'flex', alignItems: 'center', gap: '12px'
            }}
          >
              <Search size={20} />
              Find something to download
          </button>
      </div>
    </div>
  );
}
