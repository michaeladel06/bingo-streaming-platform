import React, { useEffect, useState, useRef } from 'react';
import { supabase } from '../supabaseClient';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Send, Trash2, X, MoreVertical } from 'lucide-react';
import BingoLogo from '../components/BingoLogo';
import { encryptMessage, decryptMessage } from '../utils/encryption';
import { persistentCache } from '../utils/performance';

export default function ChatPage() {
    const { friendId } = useParams();
    const [messages, setMessages] = useState([]);
    const [friend, setFriend] = useState(null);
    const [currentUser, setCurrentUser] = useState(null);
    const [loading, setLoading] = useState(true);
    const [isTyping, setIsTyping] = useState(false);
    
    // New States for Deletion Feature
    const [selectedMsgs, setSelectedMsgs] = useState([]);
    const [localDeleted, setLocalDeleted] = useState([]);
    const [showMenu, setShowMenu] = useState(false);
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const pressTimer = useRef(null);

    const scrollRef = useRef();
    const inputRef = useRef();
    const typingTimeoutRef = useRef(null);
    const activeChannelRef = useRef(null);
    const channelReadyRef = useRef(false);
    const navigate = useNavigate();

    useEffect(() => {
        const initLocalDeleted = async () => {
            const { data } = await supabase.auth.getSession();
            const session = data?.session;
            if (session?.user && friendId) {
                const key = `deleted_msgs_${session.user.id}_${friendId}`;
                setLocalDeleted(JSON.parse(localStorage.getItem(key) || '[]'));
            }
        };
        initLocalDeleted();

        let channel;
        const setup = async () => {
            channel = await setupChat();
        };

        setup();

        return () => {
            channelReadyRef.current = false;
            if (channel) supabase.removeChannel(channel);
        };
    }, [friendId]);

    useEffect(() => {
        if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
    }, [messages, localDeleted]);
    
    useEffect(() => {
        if (!currentUser || !friendId || loading || !friend) return;
        const cacheKey = `chat_data_${currentUser.id}_${friendId}`;
        persistentCache.set(cacheKey, { friend, messages });
    }, [messages, friend, currentUser, friendId, loading]);

    const saveLocalDeleted = (newIds) => {
        const key = `deleted_msgs_${currentUser.id}_${friendId}`;
        const updated = [...new Set([...localDeleted, ...newIds])];
        localStorage.setItem(key, JSON.stringify(updated));
        setLocalDeleted(updated);
    };

    const setupChat = async () => {
        const { data } = await supabase.auth.getUser();
        const user = data?.user;
        if (!user) return navigate('/auth');
        setCurrentUser(user);

        const cacheKey = `chat_data_${user.id}_${friendId}`;
        const cached = persistentCache.get(cacheKey);
        if (cached) {
            setFriend(cached.friend);
            setMessages(cached.messages);
            setLoading(false);
        }

        // Fetch friend details
        const { data: friendData } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', friendId)
            .single();
        if (friendData) setFriend(friendData);

        console.log("Chat: Fetching from both tables...");
        
        // Fetch Shares (Movies/Series)
        const { data: sharesData } = await supabase
            .from('shares')
            .select('*')
            .or(`and(sender_id.eq.${user.id},receiver_id.eq.${friendId}),and(sender_id.eq.${friendId},receiver_id.eq.${user.id})`);

        // Fetch Messages (Text)
        const { data: textData } = await supabase
            .from('messages')
            .select('*')
            .or(`and(sender_id.eq.${user.id},receiver_id.eq.${friendId}),and(sender_id.eq.${friendId},receiver_id.eq.${user.id})`);

        const decryptedTextData = textData ? await Promise.all(textData.map(async m => {
            return { ...m, content: await decryptMessage(m.content, user.id, friendId) };
        })) : [];

        const combined = [
            ...(decryptedTextData || []).map(m => ({ ...m, msgType: 'text' }))
        ].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));

        // Mark incoming messages as read
        const unreadTextIds = textData?.filter(m => m.sender_id === friendId && m.status === 'pending').map(m => m.id);
        if (unreadTextIds?.length > 0) {
            supabase.from('messages').update({ status: 'read' }).in('id', unreadTextIds).then(() => {});
        }
        const unreadShareIds = sharesData?.filter(m => m.sender_id === friendId && m.status === 'pending').map(m => m.id);
        if (unreadShareIds?.length > 0) {
            supabase.from('shares').update({ status: 'read' }).in('id', unreadShareIds).then(() => {});
        }

        setMessages(combined);
        setLoading(false);

        // Update Cache
        persistentCache.set(cacheKey, { friend: friendData || cached?.friend, messages: combined });

        // Consistent channel name
        const sortedIds = [user.id, friendId].sort();
        const channelName = `chat:${sortedIds[0]}:${sortedIds[1]}`;

        // Subscribe to real-time changes
        const channel = supabase
            .channel(channelName, {
                config: { broadcast: { self: false } }
            })
            .on('broadcast', { event: 'typing' }, (payload) => {
                if (payload.payload.senderId === friendId) {
                    setIsTyping(true);
                    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
                    typingTimeoutRef.current = setTimeout(() => setIsTyping(false), 3000);
                }
            })
            .on('broadcast', { event: 'message' }, (payload) => {
                const newMsg = payload.payload;
                setMessages(prev => {
                    if (prev.some(m => m.id === newMsg.id)) return prev;
                    return [...prev, newMsg].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
                });
            })
            .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, (payload) => {
                handleDBChange(payload, 'text', user.id);
            })
            .on('postgres_changes', { event: '*', schema: 'public', table: 'shares' }, (payload) => {
                handleDBChange(payload, 'share', user.id);
            })
            .subscribe((status) => {
                if (status === 'SUBSCRIBED') {
                    channelReadyRef.current = true;
                }
            });

        activeChannelRef.current = channel;
        return channel;
    };

    const handleDBChange = async (payload, type, localUserId) => {
        if (payload.eventType === 'INSERT') {
            const newMsg = { ...payload.new, msgType: type };
            const isRelated = (newMsg.sender_id === friendId && newMsg.receiver_id === localUserId) || 
                              (newMsg.sender_id === localUserId && newMsg.receiver_id === friendId);
            if (!isRelated) return;

            if (type === 'text' && newMsg.content) {
                newMsg.content = await decryptMessage(newMsg.content, localUserId, friendId);
            }

            setMessages(prev => {
                if (prev.some(m => m.id === newMsg.id)) return prev;
                return [...prev, newMsg].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
            });
        } else if (payload.eventType === 'UPDATE') {
            const updatedMsg = { ...payload.new, msgType: type };
            if (type === 'text' && updatedMsg.content) {
                updatedMsg.content = await decryptMessage(updatedMsg.content, localUserId, friendId);
            }
            setMessages(prev => prev.map(m => m.id === payload.new.id ? updatedMsg : m));
        } else if (payload.eventType === 'DELETE') {
            setMessages(prev => prev.filter(m => m.id !== payload.old.id));
        }
    };

    const sendMessage = async () => {
        const textToSend = inputRef.current?.value.trim() || "";
        if (!textToSend || !currentUser) return;

        const msgId = crypto.randomUUID();
        const encryptedText = await encryptMessage(textToSend, currentUser.id, friendId);

        const tempMsg = {
            id: msgId,
            sender_id: currentUser.id,
            receiver_id: friendId,
            content: textToSend, // Keep plaintext for immediate UI update
            created_at: new Date().toISOString(),
            status: 'pending',
            msgType: 'text'
        };

        setMessages(prev => [...prev, tempMsg]);
        if (inputRef.current) inputRef.current.value = '';

        if (activeChannelRef.current && channelReadyRef.current) {
            activeChannelRef.current.send({
                type: 'broadcast',
                event: 'message',
                payload: { ...tempMsg, status: 'sent' }
            });
        }

        const { error } = await supabase
            .from('messages')
            .insert({
                id: msgId,
                sender_id: currentUser.id,
                receiver_id: friendId,
                content: encryptedText
            });

        if (error) {
            console.error("Send failed:", error);
            setMessages(prev => prev.filter(m => m.id !== msgId));
        }
    };

    const notifyTyping = () => {
        if (!currentUser || !friendId || !activeChannelRef.current || !channelReadyRef.current) return;
        activeChannelRef.current.send({
            type: 'broadcast',
            event: 'typing',
            payload: { senderId: currentUser.id }
        });
    };

    // --- Deletion Logic ---
    const visibleMessages = messages.filter(m => !localDeleted.includes(m.id));

    const handlePressStart = (msgId) => {
        pressTimer.current = setTimeout(() => {
            toggleSelection(msgId);
        }, 500); // 500ms for long press
    };
    
    const handlePressEnd = () => {
        if (pressTimer.current) clearTimeout(pressTimer.current);
    };

    const toggleSelection = (msgId) => {
        setSelectedMsgs(prev => 
            prev.includes(msgId) ? prev.filter(id => id !== msgId) : [...prev, msgId]
        );
    };

    const handleMsgClick = (msgId) => {
        if (selectedMsgs.length > 0) {
            toggleSelection(msgId);
            return true;
        }
        return false;
    };

    const handleDeleteForMe = () => {
        saveLocalDeleted(selectedMsgs);
        setSelectedMsgs([]);
        setShowDeleteModal(false);
    };

    const handleDeleteForEveryone = async () => {
        const msgsToDelete = messages.filter(m => selectedMsgs.includes(m.id));
        const textIds = msgsToDelete.filter(m => m.msgType === 'text').map(m => m.id);
        const shareIds = msgsToDelete.filter(m => m.msgType === 'share').map(m => m.id);

        if (textIds.length > 0) await supabase.from('messages').delete().in('id', textIds);
        if (shareIds.length > 0) await supabase.from('shares').delete().in('id', shareIds);

        saveLocalDeleted(selectedMsgs);
        setSelectedMsgs([]);
        setShowDeleteModal(false);
    };

    const handleClearChat = () => {
        const allVisibleIds = visibleMessages.map(m => m.id);
        saveLocalDeleted(allVisibleIds);
        setShowMenu(false);
    };

    return (
        <div className="screen animate-fade-slide" style={{ background: '#000', color: '#fff', display: 'flex', flexDirection: 'column', height: '100%', alignItems: 'center' }}>
            <style>{`
                @keyframes msgPopIn {
                    0% { opacity: 0; transform: translateY(15px) scale(0.95); }
                    100% { opacity: 1; transform: translateY(0) scale(1); }
                }
                .dot-bounce {
                    width: 6px; height: 6px; background: #a1a1aa; border-radius: 50%;
                    animation: typingBounce 1.2s infinite ease-in-out;
                }
                @keyframes typingBounce {
                    0%, 100% { transform: translateY(0); opacity: 0.5; }
                    50% { transform: translateY(-4px); opacity: 1; background: #e50914; }
                }
                .message-bubble {
                    animation: msgPopIn 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards;
                }
            `}</style>

            <div style={{ width: '100%', maxWidth: '800px', display: 'flex', flexDirection: 'column', height: '100%', position: 'relative' }}>
                {/* Header */}
                <div style={{ padding: '16px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: selectedMsgs.length > 0 ? 'rgba(229,9,20,0.95)' : 'rgba(10,10,10,0.85)', backdropFilter: 'blur(20px)', zIndex: 10, borderBottom: '1px solid rgba(255,255,255,0.05)', position: 'sticky', top: 0, transition: 'background 0.2s' }}>
                    {selectedMsgs.length > 0 ? (
                        <>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                                <X size={24} color="#fff" onClick={() => setSelectedMsgs([])} style={{ cursor: 'pointer' }} />
                                <div style={{ fontWeight: 800, fontSize: '18px' }}>{selectedMsgs.length} Selected</div>
                            </div>
                            <Trash2 size={24} color="#fff" onClick={() => setShowDeleteModal(true)} style={{ cursor: 'pointer' }} />
                        </>
                    ) : (
                        <>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                                <ArrowLeft size={24} color="#fff" onClick={() => navigate(-1)} style={{ cursor: 'pointer' }} />
                                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                                    <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: '#333', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.1)' }}>
                                        {friend?.avatar_url && <img src={friend.avatar_url} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                                    </div>
                                    <div style={{ fontWeight: 800, fontSize: '17px', letterSpacing: '-0.3px' }}>{friend?.first_name || 'User'}</div>
                                </div>
                            </div>
                            <div style={{ position: 'relative' }}>
                                <MoreVertical size={24} color="#fff" onClick={() => setShowMenu(!showMenu)} style={{ cursor: 'pointer' }} />
                                {showMenu && (
                                    <div style={{ position: 'absolute', top: '100%', right: 0, marginTop: '8px', background: '#1c1c1e', borderRadius: '12px', overflow: 'hidden', boxShadow: '0 8px 24px rgba(0,0,0,0.5)', width: '140px', zIndex: 20, border: '1px solid rgba(255,255,255,0.05)' }}>
                                        <div onClick={handleClearChat} style={{ padding: '14px 16px', color: '#e50914', fontSize: '15px', fontWeight: 700, cursor: 'pointer' }}>
                                            Clear Chat
                                        </div>
                                    </div>
                                )}
                            </div>
                        </>
                    )}
                </div>

                {/* Messages Area */}
                <div
                    ref={scrollRef}
                    style={{ flex: 1, overflowY: 'auto', padding: '24px 20px', display: 'flex', flexDirection: 'column', gap: '12px' }}
                    onClick={() => setShowMenu(false)}
                >
                    {visibleMessages.map(msg => {
                        const isMe = msg.sender_id === currentUser?.id;
                        const isShare = msg.msgType === 'share';
                        const isSelected = selectedMsgs.includes(msg.id);
                        
                        let shareData = null;
                        if (isShare) {
                            // Map share table columns to shareData object
                            shareData = {
                                id: msg.content_id,
                                title: msg.title || msg.name || 'Movie/Series',
                                image: msg.image,
                                type: msg.type || 'movie'
                            };

                            // If content contains JSON, parse it for better data
                            if (msg.content && (msg.content.startsWith('{') || msg.content.includes('{'))) {
                                try {
                                    const jsonStart = msg.content.indexOf('{');
                                    const jsonData = JSON.parse(msg.content.substring(jsonStart));
                                    if (jsonData.title) shareData.title = jsonData.title;
                                    if (jsonData.image) shareData.image = jsonData.image;
                                    if (jsonData.id) shareData.id = jsonData.id;
                                    if (jsonData.type) shareData.type = jsonData.type;
                                } catch (e) {}
                            }
                            
                            // Final fallback for missing image
                            if (!shareData.image) {
                                shareData.image = 'https://images.unsplash.com/photo-1485846234645-a62644f84728?q=80&w=400&h=600&fit=crop';
                            }
                        }

                        const displayContent = msg.content || msg.message || "";
                        const upperContent = displayContent.toUpperCase();
                        
                        if (!isShare && (upperContent.startsWith('BINGO_SHARE:') || upperContent.startsWith('BINGO_SHARE:') || upperContent.startsWith('BINGGO_SHARE:') || (displayContent.startsWith('{') && displayContent.includes('"title"')))) {
                            try { 
                                const jsonStart = displayContent.indexOf('{');
                                if (jsonStart !== -1) {
                                    const jsonStr = displayContent.substring(jsonStart);
                                    const jsonData = JSON.parse(jsonStr);
                                    shareData = {
                                        id: jsonData.id || jsonData.content_id,
                                        title: jsonData.title || jsonData.name || 'Movie/Series',
                                        image: jsonData.image,
                                        type: jsonData.type || 'movie'
                                    };
                                }
                            } catch(e) {}
                        }

                        const finalIsShare = !!shareData;

                        return (
                            <div
                                key={msg.id}
                                className="message-bubble"
                                dir="auto"
                                onPointerDown={() => handlePressStart(msg.id)}
                                onPointerUp={handlePressEnd}
                                onPointerLeave={handlePressEnd}
                                onClick={(e) => {
                                    if (handleMsgClick(msg.id)) {
                                        e.preventDefault();
                                        e.stopPropagation();
                                    }
                                }}
                                style={{
                                    alignSelf: isMe ? 'flex-end' : 'flex-start',
                                    maxWidth: 'min(85%, 600px)',
                                    background: isSelected ? 'rgba(229, 9, 20, 0.4)' : (finalIsShare ? 'transparent' : (isMe ? '#e50914' : '#1a1a1a')),
                                    padding: finalIsShare ? (isSelected ? '4px' : '0') : '10px 14px',
                                    borderRadius: finalIsShare ? '16px' : (isMe ? '18px 18px 4px 18px' : '18px 18px 18px 4px'),
                                    color: '#fff',
                                    position: 'relative',
                                    boxShadow: finalIsShare ? 'none' : '0 2px 8px rgba(0,0,0,0.2)',
                                    outline: isSelected ? '2px solid #e50914' : 'none',
                                    transition: 'all 0.15s ease',
                                    cursor: selectedMsgs.length > 0 ? 'pointer' : 'default'
                                }}
                            >
                                {finalIsShare && shareData ? (
                                    <div
                                        onClick={() => {
                                            if (selectedMsgs.length === 0) {
                                                const prefix = shareData.type === 'tv' ? 'ts' : 'tm';
                                                const fullId = shareData.id?.toString().startsWith('t') ? shareData.id : `${prefix}${shareData.id}`;
                                                navigate(`/detail/${fullId}?type=${shareData.type || 'movie'}`);
                                            }
                                        }}
                                        style={{
                                            borderRadius: '16px', overflow: 'hidden', background: '#111',
                                            cursor: selectedMsgs.length > 0 ? 'pointer' : 'pointer', display: 'flex', flexDirection: 'column',
                                            boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
                                            width: '200px', border: '1px solid rgba(255,255,255,0.05)'
                                        }}
                                    >
                                        <img src={shareData.image} style={{ width: '100%', aspectRatio: '2/3', objectFit: 'cover', pointerEvents: 'none' }} />
                                        <div style={{ padding: '12px', pointerEvents: 'none' }}>
                                            <div style={{ fontWeight: 800, fontSize: '15px', color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{shareData.title || shareData.name}</div>
                                            <div style={{ fontSize: '11px', color: '#a1a1aa', marginTop: '4px', fontWeight: 600 }}>Tap to view details</div>
                                        </div>
                                    </div>
                                ) : (
                                    <div style={{ fontSize: '15px', lineHeight: '1.4', wordBreak: 'break-word', overflowWrap: 'break-word' }}>{displayContent}</div>
                                )}

                                <div style={{ fontSize: '10px', marginTop: '6px', opacity: 0.6, textAlign: 'right', display: 'flex', justifyContent: 'flex-end', gap: '4px', alignItems: 'center' }}>
                                    {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                    {isMe && (
                                        <span style={{ color: msg.status === 'read' ? '#4ade80' : '#a1a1aa', fontWeight: 900, fontSize: '12px', lineHeight: 1 }}>
                                            {msg.status === 'read' ? '✓✓' : '✓'}
                                        </span>
                                    )}
                                </div>
                            </div>
                        );
                    })}

                    {isTyping && (
                        <div className="message-bubble" style={{ alignSelf: 'flex-start', background: 'rgba(255,255,255,0.05)', padding: '14px 18px', borderRadius: '18px 18px 18px 4px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <div className="dot-bounce" style={{ animationDelay: '0s' }}></div>
                            <div className="dot-bounce" style={{ animationDelay: '0.15s' }}></div>
                            <div className="dot-bounce" style={{ animationDelay: '0.3s' }}></div>
                        </div>
                    )}
                </div>

                {/* Input Area */}
                <div style={{ padding: '16px 20px', paddingBottom: '32px', background: 'rgba(10,10,10,0.85)', backdropFilter: 'blur(20px)', position: 'sticky', bottom: 0, borderTop: '1px solid rgba(255,255,255,0.05)' }} onClick={() => setShowMenu(false)}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', background: 'rgba(255,255,255,0.08)', padding: '6px 6px 6px 16px', borderRadius: '30px', border: '1px solid rgba(255,255,255,0.05)' }}>
                        <input
                            ref={inputRef}
                            type="text"
                            dir="auto"
                            placeholder="Message..."
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                    e.preventDefault();
                                    sendMessage();
                                } else {
                                    notifyTyping();
                                }
                            }}
                            style={{ flex: 1, background: 'transparent', border: 'none', color: '#fff', fontSize: '15px', outline: 'none' }}
                        />
                        <button
                            onPointerDown={(e) => { e.preventDefault(); sendMessage(); }}
                            style={{ background: '#e50914', border: 'none', color: '#fff', width: '38px', height: '38px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', transition: 'transform 0.1s' }}
                        >
                            <Send size={18} style={{ transform: 'translateY(1px) translateX(-1px)' }} />
                        </button>
                    </div>
                </div>
            </div>

            {/* Delete Modal */}
            {showDeleteModal && (
                <div onClick={() => setShowDeleteModal(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)', zIndex: 100, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', padding: '16px' }}>
                    <div onClick={e => e.stopPropagation()} style={{ background: '#1c1c1e', width: '100%', maxWidth: '400px', borderRadius: '24px', overflow: 'hidden', animation: 'msgPopIn 0.3s forwards', border: '1px solid rgba(255,255,255,0.1)' }}>
                        <div style={{ padding: '24px 20px', textAlign: 'center', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                            <div style={{ fontWeight: 800, fontSize: '18px', marginBottom: '8px' }}>Delete Messages?</div>
                            <div style={{ fontSize: '14px', color: '#a1a1aa' }}>Are you sure you want to delete {selectedMsgs.length} selected messages?</div>
                        </div>
                        
                        {/* Only allow Delete for Everyone if all selected messages were sent by ME */}
                        {messages.filter(m => selectedMsgs.includes(m.id)).every(m => m.sender_id === currentUser?.id) && (
                            <div onClick={handleDeleteForEveryone} style={{ padding: '18px', textAlign: 'center', color: '#e50914', fontWeight: 700, fontSize: '16px', borderBottom: '1px solid rgba(255,255,255,0.05)', cursor: 'pointer' }}>
                                Delete for Everyone
                            </div>
                        )}
                        <div onClick={handleDeleteForMe} style={{ padding: '18px', textAlign: 'center', color: '#fff', fontWeight: 700, fontSize: '16px', borderBottom: '1px solid rgba(255,255,255,0.05)', cursor: 'pointer' }}>
                            Delete for Me
                        </div>
                        <div onClick={() => setShowDeleteModal(false)} style={{ padding: '18px', textAlign: 'center', color: '#a1a1aa', fontWeight: 600, fontSize: '16px', cursor: 'pointer' }}>
                            Cancel
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
