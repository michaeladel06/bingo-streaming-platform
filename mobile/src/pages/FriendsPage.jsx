import React, { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import { useNavigate } from 'react-router-dom';
import { 
  UserPlus, MessageCircle, UserCheck, 
  Clock, Search, ArrowLeft, ChevronRight,
  Users
} from 'lucide-react';
import BingoLogo from '../components/BingoLogo';
import { persistentCache } from '../utils/performance';

const FriendSkeleton = () => (
    <div className="menu-item-premium" style={{ opacity: 0.6 }}>
        <div className="shimmer-bg" style={{ width: '48px', height: '48px', borderRadius: '16px', flexShrink: 0 }} />
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div className="shimmer-bg" style={{ width: '120px', height: '14px', borderRadius: '4px' }} />
            <div className="shimmer-bg" style={{ width: '80px', height: '10px', borderRadius: '30px' }} />
        </div>
        <div className="shimmer-bg" style={{ width: '40px', height: '40px', borderRadius: '12px' }} />
    </div>
);

export default function FriendsPage() {
    const [friends, setFriends] = useState([]);
    const [pending, setPending] = useState([]);
    const [searchQuery, setSearchQuery] = useState('');
    const [searchResults, setSearchResults] = useState([]);
    const [loading, setLoading] = useState(true);
    const [currentUser, setCurrentUser] = useState(null);
    const [unreadCounts, setUnreadCounts] = useState({});
    const navigate = useNavigate();

    useEffect(() => {
        fetchData();

        let channel;
        const setupRealtime = async () => {
            const { data, error } = await supabase.auth.getUser();
            const user = data?.user;
            if (!user) return;

            channel = supabase.channel('friends-unread')
                .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `receiver_id=eq.${user.id}` }, (payload) => {
                    const senderId = payload.new.sender_id;
                    setUnreadCounts(prev => ({ ...prev, [senderId]: (prev[senderId] || 0) + 1 }));
                })
                .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'shares', filter: `receiver_id=eq.${user.id}` }, (payload) => {
                    const senderId = payload.new.sender_id;
                    setUnreadCounts(prev => ({ ...prev, [senderId]: (prev[senderId] || 0) + 1 }));
                })
                .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages', filter: `receiver_id=eq.${user.id}` }, () => {
                    // Refresh if messages are marked as read elsewhere
                    fetchData();
                })
                .subscribe();
        };

        setupRealtime();

        return () => {
            if (channel) supabase.removeChannel(channel);
        };
    }, []);

    useEffect(() => {
        if (!currentUser || loading) return;
        const cacheKey = `friends_data_${currentUser.id}`;
        persistentCache.set(cacheKey, { 
            friends, 
            pending, 
            unreadCounts 
        });
    }, [friends, pending, unreadCounts, currentUser, loading]);

    const fetchData = async () => {
        const { data, error } = await supabase.auth.getUser();
        const user = data?.user;
        if (!user) {
            navigate('/auth');
            return;
        }
        setCurrentUser(user);

        const cacheKey = `friends_data_${user.id}`;
        const cached = persistentCache.get(cacheKey);
        if (cached) {
            setFriends(cached.friends || []);
            setPending(cached.pending || []);
            setUnreadCounts(cached.unreadCounts || {});
            setLoading(false);
        }

        // Fetch friendships
        const { data: friendships } = await supabase
            .from('friendships')
            .select(`
                id,
                status,
                user_id,
                friend_id,
                friend:friend_id (id, first_name, last_name, avatar_url, friend_code),
                requester:user_id (id, first_name, last_name, avatar_url, friend_code)
            `)
            .or(`user_id.eq.${user.id},friend_id.eq.${user.id}`);

        const accepted = [];
        const received = [];

        friendships?.forEach(f => {
            const isRequester = f.user_id === user.id;
            const other = isRequester ? f.friend : f.requester;
            
            if (f.status === 'accepted') {
                accepted.push({ ...other, friendshipId: f.id });
            } else if (!isRequester) {
                received.push({ ...other, friendshipId: f.id });
            }
        });

        // Fetch unread messages
        const { data: unreadText } = await supabase
            .from('messages')
            .select('sender_id')
            .eq('receiver_id', user.id)
            .eq('status', 'pending');

        const { data: unreadShares } = await supabase
            .from('shares')
            .select('sender_id')
            .eq('receiver_id', user.id)
            .eq('status', 'pending');

        const newUnread = {};
        [...(unreadText || []), ...(unreadShares || [])].forEach(msg => {
            newUnread[msg.sender_id] = (newUnread[msg.sender_id] || 0) + 1;
        });

        setUnreadCounts(newUnread);
        setFriends(accepted);
        setPending(received);
        setLoading(false);

        // Update Cache
        persistentCache.set(cacheKey, { friends: accepted, pending: received, unreadCounts: newUnread });
    };

    const handleSearch = async () => {
        const cleanQuery = searchQuery.trim().replace('#', '');
        if (!cleanQuery) return;
        
        setLoading(true);
        const { data } = await supabase
            .from('profiles')
            .select('*')
            .eq('friend_code', cleanQuery)
            .neq('id', currentUser.id)
            .limit(1);
        setSearchResults(data || []);
        setLoading(false);
        
        if (!data || data.length === 0) {
            // Optional: fallback to name if code fails, but user asked for code specifically
            // For now, let's just alert if not found
            // alert("No user found with that friend code.");
        }
    };

    const sendRequest = async (targetId) => {
        const { error } = await supabase
            .from('friendships')
            .insert({ user_id: currentUser.id, friend_id: targetId, status: 'pending' });
        
        if (!error) {
            alert("Friend request sent!");
            setSearchResults([]);
            setSearchQuery('');
        }
    };

    const acceptRequest = async (friendshipId) => {
        const { error } = await supabase
            .from('friendships')
            .update({ status: 'accepted' })
            .eq('id', friendshipId);
        if (!error) fetchData();
    };

    return (
        <div className="screen library-page animate-fade-slide" style={{ background: '#000', overflowY: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div style={{ width: '100%', maxWidth: '800px', display: 'flex', flexDirection: 'column' }}>
                {/* Header */}
                <div style={{ padding: '60px 24px 20px', background: 'linear-gradient(to bottom, rgba(229, 9, 20, 0.08) 0%, transparent 100%)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '12px' }}>
                        <button onClick={() => navigate(-1)} style={{ background: 'rgba(255,255,255,0.05)', border: 'none', color: '#fff', width: '40px', height: '40px', borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <ArrowLeft size={20} />
                        </button>
                        <h1 style={{ fontFamily: 'Outfit', fontSize: '32px', fontWeight: 800, color: '#fff' }}>Friends</h1>
                    </div>
                    <p style={{color: '#71717a', fontSize: '14px', fontWeight: 500}}>Connect and share with your bingo squad</p>
                </div>

                <div style={{ padding: '0 24px 120px' }}>
                    {/* Search Bar */}
                    <div style={{ position: 'relative', marginBottom: '32px' }}>
                        <div className="search-input-wrap" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.05)' }}>
                            <Search size={18} color="#71717a" />
                            <input 
                                type="text" 
                                placeholder="Enter Friend Code (e.g. #ABC123)..." 
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                onKeyPress={(e) => e.key === 'Enter' && handleSearch()}
                                style={{ fontFamily: 'Inter', fontSize: '15px' }}
                            />
                            <button 
                                onClick={handleSearch}
                                style={{ background: 'var(--accent)', border: 'none', color: '#fff', padding: '6px 12px', borderRadius: '8px', fontSize: '12px', fontWeight: 700 }}
                            >
                                Find
                            </button>
                        </div>
                        
                        {searchResults.length > 0 && (
                            <div className="menu-items-group animate-fade-in" style={{ 
                                position: 'absolute', 
                                top: '100%', 
                                left: 0, 
                                right: 0, 
                                zIndex: 1000, 
                                marginTop: '12px', 
                                background: '#0a0a0a', 
                                border: '1px solid rgba(255,255,255,0.1)',
                                boxShadow: '0 20px 50px rgba(0,0,0,0.9)',
                                borderRadius: '24px',
                                overflow: 'hidden'
                            }}>
                                {searchResults.map(user => (
                                    <div key={user.id} className="menu-item-premium" style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                                        <div style={{ width: '40px', height: '40px', borderRadius: '12px', background: '#222', overflow: 'hidden', flexShrink: 0 }}>
                                            {user.avatar_url && <img src={user.avatar_url} style={{width: '100%', height:'100%', objectFit: 'cover'}} />}
                                        </div>
                                        <div style={{ flex: 1 }}>
                                            <div style={{ fontWeight: 700, fontSize: '14px' }}>{user.first_name || 'User'}</div>
                                            <div style={{ fontSize: '11px', color: '#71717a' }}>#{user.friend_code}</div>
                                        </div>
                                        <button onClick={() => sendRequest(user.id)} style={{ background: 'rgba(255,255,255,0.05)', border: 'none', color: 'var(--accent)', padding: '8px', borderRadius: '10px' }}>
                                            <UserPlus size={18} />
                                        </button>
                                    </div>
                                ))}
                                <button 
                                    onClick={() => setSearchResults([])}
                                    style={{ 
                                        width: '100%', 
                                        padding: '16px', 
                                        background: 'rgba(255,255,255,0.03)', 
                                        border: 'none', 
                                        borderTop: '1px solid rgba(255,255,255,0.05)',
                                        color: '#fff', 
                                        fontSize: '11px', 
                                        fontWeight: 800, 
                                        textTransform: 'uppercase', 
                                        letterSpacing: '2px',
                                        cursor: 'pointer'
                                    }}
                                >
                                    Clear Search
                                </button>
                            </div>
                        )}
                    </div>

                    {/* Pending Requests */}
                    {pending.length > 0 && (
                        <section style={{ marginBottom: '32px' }}>
                            <h3 className="menu-section-title" style={{ color: 'var(--accent)' }}>PENDING REQUESTS</h3>
                            <div className="menu-items-group" style={{ background: 'rgba(229, 9, 20, 0.03)', borderColor: 'rgba(229, 9, 20, 0.1)' }}>
                                {pending.map(user => (
                                    <div key={user.id} className="menu-item-premium" style={{ borderBottom: '1px solid rgba(229, 9, 20, 0.05)' }}>
                                        <div style={{ width: '44px', height: '44px', borderRadius: '14px', background: '#222', overflow: 'hidden' }}>
                                            {user.avatar_url && <img src={user.avatar_url} style={{width: '100%', height:'100%', objectFit: 'cover'}} />}
                                        </div>
                                        <div style={{ flex: 1 }}>
                                            <div style={{ fontWeight: 700, fontSize: '14px' }}>{user.first_name || 'User'}</div>
                                            <div style={{ fontSize: '11px', color: 'var(--accent)' }}>Wants to connect</div>
                                        </div>
                                        <button onClick={() => acceptRequest(user.friendshipId)} style={{ background: 'var(--accent)', border: 'none', color: '#fff', padding: '8px 16px', borderRadius: '12px', fontWeight: 700, fontSize: '12px' }}>
                                            Accept
                                        </button>
                                    </div>
                                ))}
                            </div>
                        </section>
                    )}

                    {/* Friends List */}
                    <section>
                        <h3 className="menu-section-title">MY SQUAD</h3>
                        {loading ? (
                            <div className="menu-items-group">
                                {[1, 2, 3, 4, 5].map(i => <FriendSkeleton key={i} />)}
                            </div>
                        ) : friends.length === 0 ? (
                            <div style={{ textAlign: 'center', padding: '60px 20px', background: 'rgba(255,255,255,0.02)', borderRadius: '24px', border: '1px dashed rgba(255,255,255,0.05)' }}>
                                <div style={{ width: '64px', height: '64px', borderRadius: '22px', background: 'rgba(255,255,255,0.03)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px' }}>
                                    <Users size={32} color="#3f3f46" strokeWidth={1.5} />
                                </div>
                                <h4 style={{ color: '#fff', marginBottom: '8px', fontFamily: 'Outfit' }}>No friends yet</h4>
                                <p style={{ fontSize: '14px', color: '#71717a', lineHeight: 1.5 }}>Find your friends and share what you're watching!</p>
                            </div>
                        ) : (
                            <div className="menu-items-group">
                                {friends.map(friend => {
                                    const unread = unreadCounts[friend.id] || 0;
                                    return (
                                    <div 
                                        key={friend.id} 
                                        onClick={() => navigate(`/chat/${friend.id}`)}
                                        className="menu-item-premium"
                                    >
                                        <div style={{ width: '48px', height: '48px', borderRadius: '16px', background: '#222', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.05)', position: 'relative' }}>
                                            {friend.avatar_url && <img src={friend.avatar_url} style={{width: '100%', height:'100%', objectFit: 'cover'}} />}
                                        </div>
                                        <div style={{ flex: 1, position: 'relative' }}>
                                            <div style={{ fontWeight: 700, fontSize: '15px', color: unread > 0 ? '#fff' : '#e4e4e7' }}>{friend.first_name} {friend.last_name}</div>
                                            {unread > 0 && <div style={{ fontSize: '12px', color: '#e50914', fontWeight: 600, marginTop: '2px' }}>New message!</div>}
                                        </div>
                                        <div style={{ position: 'relative', background: unread > 0 ? '#e50914' : 'rgba(229, 9, 20, 0.08)', width: '40px', height: '40px', borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: unread > 0 ? '#fff' : 'var(--accent)', transition: 'all 0.2s' }}>
                                            <MessageCircle size={20} />
                                            {unread > 0 && (
                                                <div style={{ position: 'absolute', top: '-6px', right: '-6px', background: '#fff', color: '#e50914', fontSize: '11px', fontWeight: 800, padding: '2px 6px', borderRadius: '10px', boxShadow: '0 2px 8px rgba(0,0,0,0.3)' }}>
                                                    {unread}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                )})}
                            </div>
                        )}
                    </section>
                </div>
            </div>
        </div>
    );
}
