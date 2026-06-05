import React from 'react';
import { ChevronLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export default function AdminDashboard() {
  const navigate = useNavigate();

  return (
    <div className="screen admin-screen" style={{ background: '#000', display: 'flex', flexDirection: 'column' }}>
      <div className="top-app-bar" style={{ position: 'relative', padding: '15px 20px', background: '#000', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
        <button className="icon-btn-premium" onClick={() => navigate('/profile')}>
          <ChevronLeft size={24} />
        </button>
        <span className="home-logo-premium" style={{ fontSize: '18px' }}>ADMIN CONSOLE</span>
        <div style={{ width: '44px' }} /> {/* Spacer */}
      </div>
      
      <div style={{ flex: 1, width: '100%', height: '100%', overflow: 'hidden' }}>
        <iframe 
          src="/admin/index.html" 
          style={{ 
            width: '100%', 
            height: '100%', 
            border: 'none',
            background: '#000' 
          }}
          title="Admin Dashboard"
        />
      </div>
    </div>
  );
}
