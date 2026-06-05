import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '../supabaseClient';
import { useNavigate, useParams } from 'react-router-dom';
import {
  User, LogOut, Settings, Heart, Clock, Bell,
  UserCheck, ChevronRight, Edit3, Shield,
  HelpCircle, Library, Download, UserPlus, 
  Search, X, Copy, Check, Zap, Info
} from 'lucide-react';
import { Preferences } from '@capacitor/preferences';
import { useAppStore } from '../store/appStore';
import BingoLogo from '../components/BingoLogo';
import { persistentCache } from '../utils/performance';
import PullToRefresh from '../components/PullToRefresh';

export default function Profile() {
  const { id } = useParams();
  const [currentUser, setCurrentUser] = useState(null);
  const [viewedUser, setViewedUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [stats, setStats] = useState({ friends: 0, library: 0 });
  const [loading, setLoading] = useState(true);
  const [isEditingAvatar, setIsEditingAvatar] = useState(false);
  const [selectedStyle, setSelectedStyle] = useState(null);
  const [friendshipStatus, setFriendshipStatus] = useState(null); // null, 'pending', 'accepted'
  const [isRequester, setIsRequester] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showComingSoon, setShowComingSoon] = useState(false);
  
  const navigate = useNavigate();

  const avatarStyles = [
    'adventurer', 'avataaars', 'bottts-neutral', 'pixel-art',
    'lorelei', 'notionists', 'miniavs', 'big-smile'
  ];

  const variants = Array.from({ length: 9 }, (_, i) => `seed-${i + 1}`);

  const fetchProfileData = async (isRefresh = false) => {
    const { data, error } = await supabase.auth.getUser();
    const authUser = data?.user;
    if (!authUser || error) {
      navigate('/auth');
      return;
    }
    setCurrentUser(authUser);

    const targetId = id || authUser.id;
    const isOwnProfile = targetId === authUser.id;
    const cacheKey = `profile_data_${targetId}`;

    if (!isRefresh) {
      const cached = persistentCache.get(cacheKey);
      if (cached) {
        setProfile(cached.profile);
        setStats(cached.stats);
        setFriendshipStatus(cached.friendshipStatus);
        setIsRequester(cached.isRequester);
        setLoading(false);
      } else {
        setLoading(true);
      }
    }

    const { data: profileData } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', targetId)
      .single();

    if (profileData) {
      setProfile(profileData);
      
      const [friendsRes, libraryRes] = await Promise.all([
        supabase.from('friendships').select('id', { count: 'exact' }).eq('status', 'accepted').or(`user_id.eq.${targetId},friend_id.eq.${targetId}`),
        supabase.from('watchlist').select('id', { count: 'exact' }).eq('user_id', targetId)
      ]);

      const newStats = {
        friends: friendsRes.count || 0,
        library: libraryRes.count || 0
      };
      setStats(newStats);

      let newStatus = null;
      let newIsRequester = false;

      if (!isOwnProfile) {
        const { data: friendship } = await supabase
          .from('friendships')
          .select('*')
          .or(`and(user_id.eq.${authUser.id},friend_id.eq.${targetId}),and(user_id.eq.${targetId},friend_id.eq.${authUser.id})`)
          .single();
        
        if (friendship) {
          newStatus = friendship.status;
          newIsRequester = friendship.user_id === authUser.id;
          setFriendshipStatus(newStatus);
          setIsRequester(newIsRequester);
        } else {
          setFriendshipStatus(null);
        }
      }

      persistentCache.set(cacheKey, { 
        profile: profileData, 
        stats: newStats, 
        friendshipStatus: newStatus, 
        isRequester: newIsRequester 
      });
    }
    
    setLoading(false);
  };

  useEffect(() => {
    fetchProfileData();
  }, [id, navigate]);

  useEffect(() => {
    if (!currentUser || loading || !profile) return;
    const targetId = id || currentUser.id;
    const cacheKey = `profile_data_${targetId}`;
    persistentCache.set(cacheKey, { 
      profile, 
      stats, 
      friendshipStatus, 
      isRequester 
    });
  }, [profile, stats, friendshipStatus, isRequester, currentUser, loading, id]);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    navigate('/auth');
  };

  const handleSearch = async () => {
    const cleanQuery = searchQuery.trim().replace('#', '');
    if (!cleanQuery) {
        setSearchResults([]);
        return;
    }
    setIsSearching(true);
    const { data } = await supabase
        .from('profiles')
        .select('*')
        .eq('friend_code', cleanQuery)
        .neq('id', currentUser.id)
        .limit(1);
    setSearchResults(data || []);
    setIsSearching(false);
  };

  const sendFriendRequest = async () => {
    if (!profile || !currentUser) return;
    const { error } = await supabase
      .from('friendships')
      .insert({ user_id: currentUser.id, friend_id: profile.id, status: 'pending' });
    
    if (!error) {
      setFriendshipStatus('pending');
      setIsRequester(true);
    }
  };

  const copyCode = () => {
    if (profile?.friend_code) {
        navigator.clipboard.writeText(profile.friend_code);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    }
  };

  const saveAvatar = async (url) => {
    setLoading(true);
    const { error } = await supabase
      .from('profiles')
      .update({ avatar_url: url })
      .eq('id', currentUser.id);

    if (!error) {
      setProfile({ ...profile, avatar_url: url });
      setIsEditingAvatar(false);
      setSelectedStyle(null);
    }
    setLoading(false);
  };

  const handleComingSoon = () => {
    setShowComingSoon(true);
    setTimeout(() => setShowComingSoon(false), 3000);
  };

  const resetOnboarding = async () => {
    try {
        await Preferences.remove({ key: 'hasSeenOnboarding' });
        useAppStore.getState().setShowOnboarding(true);
        navigate('/onboarding');
    } catch (e) {
        console.error("Failed to reset onboarding:", e);
    }
  };

  if (loading && !profile) return (
    <div className="screen detail-page" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#000' }}>
      <BingoLogo size={36} fontSize={24} style={{ justifyContent: 'center' }} />
    </div>
  );

  const isOwnProfile = !id || id === currentUser?.id;
  const displayName = profile ? `${profile.first_name || ''} ${profile.last_name || ''}`.trim() || profile.friend_code : 'User';

  return (
    <PullToRefresh 
      className="screen profile-page animate-fade-slide" 
      onRefresh={() => fetchProfileData(true)}
    >
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%', minHeight: '100%' }}>
        <div style={{ width: '100%', maxWidth: '800px', display: 'flex', flexDirection: 'column' }}>
        {/* Header Section */}
        <div className="profile-header-premium">
          <div className="profile-avatar-wrap">
            <div className="profile-avatar-glow" />
            <div className="profile-avatar-inner">
              {profile?.avatar_url ? (
                <img src={profile.avatar_url} alt="Profile" />
              ) : (
                <User size={50} color="rgba(255,255,255,0.2)" />
              )}
            </div>
            {isOwnProfile && (
              <button className="profile-badge-edit" onClick={() => setIsEditingAvatar(true)}>
                <Edit3 size={14} />
              </button>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
            <h2 className="profile-name-premium" style={{ margin: 0 }}>
              {displayName}
            </h2>
            {profile?.is_premium && (
              <span className="premium-badge-pro" title="Premium Member">
                <Star size={16} fill="#eab308" color="#eab308" />
              </span>
            )}
            {profile?.is_verified && (
              <span className="verified-badge" title="Verified Account">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                  <circle cx="12" cy="12" r="12" fill="#3b82f6"/>
                  <path d="M7 12.5l3.5 3.5 6.5-7" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </span>
            )}
          </div>
          
          <div className="profile-info-badges" style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
              <div className="friend-code-badge" onClick={copyCode}>
                  <span>#{profile?.friend_code}</span>
                  {copied ? <Check size={12} color="#22c55e" /> : <Copy size={12} />}
              </div>
              {!isOwnProfile && friendshipStatus === 'accepted' && (
                  <div className="status-badge-accepted">Friends</div>
              )}
          </div>

          {!isOwnProfile && (
              <div style={{ marginTop: '20px', width: '100%', maxWidth: '200px' }}>
                  {friendshipStatus === null && (
                      <button className="btn-add-friend" onClick={sendFriendRequest}>
                          <UserPlus size={18} /> Add Friend
                      </button>
                  )}
                  {friendshipStatus === 'pending' && (
                      <button className="btn-add-friend pending" disabled>
                          <Clock size={18} /> {isRequester ? 'Request Sent' : 'Accept Request'}
                      </button>
                  )}
                  {friendshipStatus === 'accepted' && (
                      <button className="btn-add-friend accepted" onClick={() => navigate(`/chat/${profile.id}`)}>
                          <UserCheck size={18} /> Message
                      </button>
                  )}
              </div>
          )}
        </div>

        {/* Stats Cards */}
        <div className="profile-stats-row">
          <div className="stat-card-premium" onClick={() => isOwnProfile && navigate('/friends')}>
            <span className="stat-value-premium">{stats.friends}</span>
            <span className="stat-label-premium">Friends</span>
          </div>
          <div className="stat-card-premium">
            <span className="stat-value-premium">{profile?.watch_time_minutes || 0}m</span>
            <span className="stat-label-premium">Watched</span>
          </div>
          <div className="stat-card-premium" onClick={() => isOwnProfile && navigate('/library')}>
            <span className="stat-value-premium">{stats.library}</span>
            <span className="stat-label-premium">Library</span>
          </div>
        </div>

        {isOwnProfile && (
          <div className="profile-menu-section">
              <h3 className="menu-section-title">Find Others</h3>
              <div className="search-input-wrap" style={{ marginBottom: '12px' }}>
                  <Search size={18} color="#71717a" />
                  <input 
                      type="text" 
                      placeholder="Enter Friend Code (e.g. #ABC123)..." 
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onKeyPress={(e) => e.key === 'Enter' && handleSearch()}
                  />
                  {searchQuery && <X size={18} color="#71717a" onClick={() => { setSearchQuery(''); setSearchResults([]); }} />}
              </div>
              
              {searchResults.length > 0 && (
                  <div className="menu-items-group" style={{ marginBottom: '20px' }}>
                      {searchResults.map(u => (
                          <div key={u.id} className="menu-item-premium" onClick={() => { navigate(`/profile/${u.id}`); setSearchQuery(''); setSearchResults([]); }}>
                              <div className="menu-item-icon-wrap" style={{ overflow: 'hidden' }}>
                                  {u.avatar_url ? <img src={u.avatar_url} style={{width:'100%', height:'100%', objectFit:'cover'}} /> : <User size={20} />}
                              </div>
                              <div style={{ flex: 1 }}>
                                  <div className="menu-item-label" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                    {u.first_name || 'User'}
                                    {u.is_premium && (
                                      <Star size={14} fill="#eab308" color="#eab308" />
                                    )}
                                    {u.is_verified && (
                                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                                        <circle cx="12" cy="12" r="12" fill="#3b82f6"/>
                                        <path d="M7 12.5l3.5 3.5 6.5-7" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
                                      </svg>
                                    )}
                                  </div>
                                  <div style={{ fontSize: '11px', color: '#71717a' }}>#{u.friend_code}</div>
                              </div>
                              <ChevronRight size={18} className="menu-item-arrow" />
                          </div>
                      ))}
                  </div>
              )}
          </div>
        )}

        {/* Menu Sections */}
        <div className="profile-menu-section">
          <h3 className="menu-section-title">Personal</h3>
          <div className="menu-items-group">
            <ProfileMenuItem
              icon={<UserCheck size={20} />}
              label="Friends & Social"
              onClick={() => navigate('/friends')}
            />
            <ProfileMenuItem
              icon={<Heart size={20} />}
              label="My Favorites"
              onClick={() => navigate('/library')}
            />
            <ProfileMenuItem
              icon={<Clock size={20} />}
              label="Watch History"
              onClick={handleComingSoon}
            />
          </div>
        </div>

        {isOwnProfile && (
          <>


            <div className="profile-menu-section">
              <h3 className="menu-section-title">Settings</h3>
              <div className="menu-items-group">
                <ProfileMenuItem
                  icon={<Bell size={20} />}
                  label="Notifications"
                  onClick={handleComingSoon}
                />
                <ProfileMenuItem
                  icon={<Shield size={20} />}
                  label="Privacy & Security"
                  onClick={handleComingSoon}
                />
                <ProfileMenuItem
                  icon={<Settings size={20} />}
                  label="App Settings"
                  onClick={handleComingSoon}
                />
              </div>
            </div>

            <div className="profile-menu-section">
              <h3 className="menu-section-title">Support</h3>
              <div className="menu-items-group">
                <ProfileMenuItem
                  icon={<HelpCircle size={20} />}
                  label="Help & Feedback"
                  onClick={handleComingSoon}
                />
                <ProfileMenuItem
                  icon={<Info size={20} />}
                  label="Replay Tutorial"
                  onClick={resetOnboarding}
                />
              </div>
            </div>

            {currentUser?.email === 'elking.ma33@gmail.com' && (
              <button 
                className="btn-logout-premium" 
                style={{ marginBottom: '16px', background: '#1f2937', color: '#fff' }}
                onClick={() => navigate('/admin')}
              >
                <Shield size={20} /> Open Admin Dashboard
              </button>
            )}

            <button className="btn-logout-premium" onClick={handleSignOut}>
              <LogOut size={20} /> Sign Out
            </button>
          </>
        )}
      </div>

      {/* Avatar Selection Modal */}
      {isEditingAvatar && createPortal(
        <div className="modal-overlay" style={{ zIndex: 100000 }}>
          <div className="modal-content" style={{ maxWidth: '400px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
              <h3 className="modal-title" style={{ margin: 0, textAlign: 'left' }}>
                {selectedStyle ? 'CHOOSE YOUR CHARACTER' : 'CHOOSE AVATAR STYLE'}
              </h3>
              {selectedStyle && (
                <button onClick={() => setSelectedStyle(null)} style={{ background: 'none', border: 'none', color: 'var(--accent)', fontWeight: 700, fontSize: '12px' }}>
                  Back
                </button>
              )}
            </div>

            {!selectedStyle ? (
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: '12px',
                maxHeight: '400px',
                overflowY: 'auto',
                padding: '10px 0'
              }}>
                {avatarStyles.map(style => (
                  <div
                    key={style}
                    onClick={() => setSelectedStyle(style)}
                    style={{
                      background: 'rgba(255,255,255,0.03)',
                      borderRadius: '16px',
                      padding: '8px',
                      cursor: 'pointer',
                      border: '1px solid rgba(255,255,255,0.05)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: '8px'
                    }}
                  >
                    <img
                      src={`https://api.dicebear.com/7.x/${style}/svg?seed=preview`}
                      style={{ width: '60px', height: '60px' }}
                      alt={style}
                    />
                    <span style={{ fontSize: '10px', color: '#71717a', textTransform: 'capitalize' }}>
                      {style.replace('-', ' ')}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: '12px',
                maxHeight: '400px',
                overflowY: 'auto',
                padding: '10px 0'
              }}>
                {variants.map(seed => {
                  const url = `https://api.dicebear.com/7.x/${selectedStyle}/svg?seed=${seed}`;
                  return (
                    <div
                      key={seed}
                      onClick={() => saveAvatar(url)}
                      style={{
                        background: 'rgba(255,255,255,0.03)',
                        borderRadius: '16px',
                        padding: '8px',
                        cursor: 'pointer',
                        border: '1px solid rgba(255,255,255,0.05)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}
                    >
                      <img src={url} style={{ width: '55px', height: '55px' }} alt="variant" />
                    </div>
                  );
                })}
              </div>
            )}

            <button className="btn-modal-cancel" onClick={() => { setIsEditingAvatar(false); setSelectedStyle(null); }} style={{ padding: '14px', borderRadius: '12px', marginTop: '10px' }}>
              Cancel
            </button>
          </div>
        </div>,
        document.getElementById('mobile-frame') || document.body
      )}
      {/* Coming Soon Popup */}
      {showComingSoon && createPortal(
        <div className="coming-soon-popup" onClick={() => setShowComingSoon(false)}>
          <div className="coming-soon-icon">
            <Zap size={20} fill="currentColor" />
          </div>
          <div className="coming-soon-text">
            <span className="coming-soon-title">Available Soon</span>
            <span className="coming-soon-sub">We're working on this feature! 🚀</span>
          </div>
        </div>,
        document.getElementById('mobile-frame') || document.body
      )}
      </div>
    </PullToRefresh>
  );
}

function ProfileMenuItem({ icon, label, onClick }) {
  return (
    <div className="menu-item-premium" onClick={onClick}>
      <div className="menu-item-icon-wrap">{icon}</div>
      <span className="menu-item-label">{label}</span>
      <ChevronRight size={18} className="menu-item-arrow" />
    </div>
  );
}
