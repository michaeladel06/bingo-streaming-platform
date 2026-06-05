import React, { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import { Mail, Lock, Eye, EyeOff } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import BingoLogo from '../components/BingoLogo';

function GoogleIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M47.532 24.552c0-1.636-.147-3.2-.42-4.704H24v9.004h13.196c-.572 3.064-2.3 5.66-4.9 7.4v6.148h7.932c4.636-4.272 7.304-10.568 7.304-17.848z" fill="#4285F4"/>
      <path d="M24 48c6.624 0 12.18-2.196 16.228-5.952l-7.932-6.148c-2.196 1.472-5.004 2.34-8.296 2.34-6.38 0-11.784-4.308-13.716-10.1H2.084v6.352C6.116 42.56 14.48 48 24 48z" fill="#34A853"/>
      <path d="M10.284 28.14A14.41 14.41 0 0 1 9.5 24c0-1.44.248-2.836.784-4.14V13.508H2.084A23.996 23.996 0 0 0 0 24c0 3.876.928 7.548 2.084 10.492l8.2-6.352z" fill="#FBBC05"/>
      <path d="M24 9.54c3.6 0 6.824 1.236 9.364 3.664l7.02-7.02C36.168 2.196 30.612 0 24 0 14.48 0 6.116 5.44 2.084 13.508l8.2 6.352C12.216 13.848 17.62 9.54 24 9.54z" fill="#EA4335"/>
    </svg>
  );
}

export default function Auth() {
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSignUp, setIsSignUp] = useState(false);
  const navigate = useNavigate();

  // Handle OAuth callback: Supabase puts tokens in the URL hash after redirect
  useEffect(() => {
    const { hash, search } = window.location;
    if (hash || search) {
      supabase.auth.getSession().then(({ data }) => {
        const session = data?.session;
        if (session) {
          navigate('/', { replace: true });
        }
      });
    }

    // Listen for sign-in events (e.g. after OAuth redirect back)
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') && session) {
        // If we are on the Netlify web domain, try to hand off to the native app
        if (window.location.hostname.includes('netlify.app')) {
          const hash = window.location.hash || window.location.search;
          
          // Try simplified custom scheme (extremely reliable)
          window.location.href = `binggoo://auth${hash}`;
          
          // Fallback to Intent after a short delay
          setTimeout(() => {
            const intentUrl = `intent://auth${hash}#Intent;scheme=binggoo;package=com.binggoo.app;end`;
            window.location.href = intentUrl;
          }, 1000);
        }
        navigate('/', { replace: true });
      }
    });
    return () => subscription.unsubscribe();
  }, [navigate]);

  const handleAuth = async (e) => {
    e.preventDefault();
    
    if (isSignUp && password !== confirmPassword) {
        alert("Passwords do not match!");
        return;
    }

    setLoading(true);
    
    try {
        if (isSignUp) {
            const { error } = await supabase.auth.signUp({ 
                email, 
                password,
                options: {
                    data: {
                        first_name: firstName,
                        last_name: lastName
                    }
                }
            });
            if (error) throw error;
            alert('Check your email for the confirmation link!');
        } else {
            const { data: authData, error } = await supabase.auth.signInWithPassword({ email, password });
            if (error) throw error;
            
            // Check ban status immediately
            const { data: profile } = await supabase
                .from('profiles')
                .select('is_banned')
                .eq('id', authData.user.id)
                .single();
                
            if (profile?.is_banned) {
                await supabase.auth.signOut();
                alert('Your account has been suspended due to violations of our terms of service.');
                return;
            }
            
            navigate('/');
        }
    } catch (error) {
        alert(error.error_description || error.message);
    } finally {
        setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setGoogleLoading(true);
    try {
      const { SITE_URL } = await import('../constants');
      const { Browser } = await import('@capacitor/browser');
      const redirectTo = `${SITE_URL}/auth`;
      
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          skipBrowserRedirect: true, // IMPORTANT: Don't redirect the main window
          queryParams: {
            access_type: 'offline',
            prompt: 'consent',
          },
        },
      });

      if (error) throw error;
      
      if (data?.url) {
        await Browser.open({ url: data.url, windowName: '_self' });
      }
    } catch (error) {
      alert(error.error_description || error.message);
      setGoogleLoading(false);
    }
  };

  return (
    <div className="screen auth-page animate-fade-slide" style={{ background: '#000', padding: '40px 24px', overflowY: 'auto' }}>

      <div style={{ marginTop: '80px', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <BingoLogo size={64} fontSize={48} style={{ marginBottom: '10px', justifyContent: 'center' }} />
        <p style={{ color: '#71717a', fontSize: '14px', marginBottom: '40px' }}>
            {isSignUp ? 'Create your cinematic journey' : 'Welcome back to the big screen'}
        </p>
      </div>

      {/* Google Sign In */}
      <button
        className="btn-google-signin"
        onClick={handleGoogleSignIn}
        disabled={googleLoading}
      >
        {googleLoading ? (
          <span className="spinner-small" />
        ) : (
          <GoogleIcon />
        )}
        {googleLoading ? 'Connecting...' : 'Continue with Google'}
      </button>

      {/* Divider */}
      <div className="auth-divider">
        <span className="auth-divider-line" />
        <span className="auth-divider-text">or</span>
        <span className="auth-divider-line" />
      </div>

      <form onSubmit={handleAuth} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {isSignUp && (
          <>
            <div className="auth-input-group">
                <input 
                    type="text" 
                    placeholder="First Name" 
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className="auth-input"
                    required={isSignUp}
                    style={{ paddingLeft: '20px' }}
                />
            </div>
            <div className="auth-input-group">
                <input 
                    type="text" 
                    placeholder="Last Name" 
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className="auth-input"
                    required={isSignUp}
                    style={{ paddingLeft: '20px' }}
                />
            </div>
          </>
        )}

        <div className="auth-input-group">
            <Mail size={20} color="#71717a" style={{ position: 'absolute', left: '16px', top: '20px' }} />
            <input 
                type="email" 
                placeholder="Email Address" 
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="auth-input"
                required
            />
        </div>

        <div className="auth-input-group" style={{ position: 'relative' }}>
            <Lock size={20} color="#71717a" style={{ position: 'absolute', left: '16px', top: '20px' }} />
            <input 
                type={showPassword ? "text" : "password"} 
                placeholder="Password" 
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="auth-input"
                required
            />
            <button 
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                style={{ position: 'absolute', right: '16px', top: '20px', background: 'transparent', border: 'none', padding: 0, cursor: 'pointer', display: 'flex', alignItems: 'center' }}
            >
                {showPassword ? <EyeOff size={20} color="#71717a" /> : <Eye size={20} color="#71717a" />}
            </button>
        </div>

        {isSignUp && (
            <div className="auth-input-group" style={{ position: 'relative' }}>
                <Lock size={20} color="#71717a" style={{ position: 'absolute', left: '16px', top: '20px' }} />
                <input 
                    type={showPassword ? "text" : "password"} 
                    placeholder="Confirm Password" 
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="auth-input"
                    required={isSignUp}
                />
            </div>
        )}

        <button className="btn-play-premium" style={{ marginTop: '20px', height: '60px' }} disabled={loading}>
            {loading ? 'Processing...' : (isSignUp ? 'Sign Up' : 'Sign In')}
        </button>
      </form>

      <div style={{ marginTop: '30px', textAlign: 'center', paddingBottom: '40px' }}>
          <span style={{ color: '#71717a' }}>
              {isSignUp ? 'Already have an account? ' : "Don't have an account? "}
          </span>
          <button 
            onClick={() => setIsSignUp(!isSignUp)}
            style={{ background: 'transparent', border: 'none', color: '#e50914', fontWeight: 700, padding: '0 4px' }}
          >
              {isSignUp ? 'Sign In' : 'Sign Up Now'}
          </button>
      </div>
    </div>
  );
}
