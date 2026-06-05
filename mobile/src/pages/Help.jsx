import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, HelpCircle, ChevronDown, Mail, MessageSquare, Bug, Star, ExternalLink, Shield } from 'lucide-react';

const FAQS = [
  {
    q: 'How do I download a movie or series?',
    a: 'Open the title page and tap the Download button. Choose your preferred quality and subtitles. The download will start immediately and you can find it in the Downloads tab.'
  },
  {
    q: 'Why does playback buffer on slow networks?',
    a: 'When BINGO detects a slow connection, it will offer to take you straight to your offline downloads. You can also manually lower the video quality from App Settings → Default Video Quality.'
  },
  {
    q: 'Can I watch downloaded content offline?',
    a: 'Yes — once a download completes, the title is available in the Downloads tab even with no internet. Tap the play button to start offline playback.'
  },
  {
    q: 'How do I change the default video player?',
    a: 'Go to Profile → App Settings → Default Player and pick In-App, External App, or Ask Each Time. Some devices support hardware-accelerated players via external apps.'
  },
  {
    q: 'Is my watch history private?',
    a: 'By default your watch history is stored only on this device to power the resume feature. You can disable this in Profile → Privacy & Security → Save Watch History.'
  },
  {
    q: 'How do I report a bug or request a feature?',
    a: 'Use the "Send Feedback" button below or email us at support@bingo.app. Please include your device model and OS version for bug reports.'
  },
  {
    q: 'How do I delete my account?',
    a: 'Go to Profile → Privacy & Security → Danger Zone → Delete Account. Deletion is permanent, so make sure to download anything you want to keep first.'
  },
  {
    q: 'Does BINGO support AirPlay or Chromecast?',
    a: 'External players opened from BINGO support cast-capable apps such as VLC or MX Player. Native casting from the in-app player is on our roadmap.'
  }
];

function FaqItem({ item, isOpen, onToggle }) {
  return (
    <div style={{ background: 'rgba(255,255,255,0.03)', borderRadius: '14px', border: '1px solid rgba(255,255,255,0.05)', overflow: 'hidden' }}>
      <button
        onClick={onToggle}
        style={{
          width: '100%',
          padding: '16px',
          background: 'transparent',
          border: 'none',
          color: '#fff',
          fontSize: '14px',
          fontWeight: 600,
          textAlign: 'left',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px'
        }}
      >
        <span style={{ flex: 1 }}>{item.q}</span>
        <ChevronDown
          size={18}
          color="#a1a1aa"
          style={{ transition: 'transform 0.2s', transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)', flexShrink: 0 }}
        />
      </button>
      {isOpen && (
        <div style={{ padding: '0 16px 16px', color: '#a1a1aa', fontSize: '13px', lineHeight: 1.6 }}>
          {item.a}
        </div>
      )}
    </div>
  );
}

function Section({ title, children }) {
  return (
    <div className="profile-menu-section">
      <h3 className="menu-section-title">{title}</h3>
      <div className="menu-items-group">{children}</div>
    </div>
  );
}

function Row({ icon, title, description, right, onClick }) {
  return (
    <div
      onClick={onClick}
      style={{ display: 'flex', alignItems: 'center', gap: '14px', padding: '14px 16px', cursor: onClick ? 'pointer' : 'default' }}
    >
      <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: 'rgba(229, 9, 20, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--accent)', flexShrink: 0 }}>
        {icon}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: '14px', fontWeight: 600, color: '#fff', marginBottom: description ? '2px' : 0 }}>{title}</div>
        {description && <div style={{ fontSize: '12px', color: '#71717a', lineHeight: 1.4 }}>{description}</div>}
      </div>
      {right}
    </div>
  );
}

export default function Help() {
  const navigate = useNavigate();
  const [openIdx, setOpenIdx] = useState(null);
  const [feedback, setFeedback] = useState('');
  const [feedbackType, setFeedbackType] = useState('general');
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);

  const handleSendFeedback = () => {
    if (!feedback.trim()) return;
    const subject = encodeURIComponent(`BINGO Feedback (${feedbackType})`);
    const body = encodeURIComponent(
      `Type: ${feedbackType}\n\n${feedback}\n\n—\nDevice: ${navigator.userAgent}`
    );
    window.location.href = `mailto:support@bingo.app?subject=${subject}&body=${body}`;
    setFeedbackSent(true);
    setTimeout(() => {
      setShowFeedback(false);
      setFeedback('');
      setFeedbackSent(false);
    }, 2000);
  };

  return (
    <div className="screen library-page animate-fade-slide" style={{ background: '#000', minHeight: '100vh' }}>
      <div style={{ padding: '60px 24px 20px', background: 'linear-gradient(to bottom, rgba(229, 9, 20, 0.08) 0%, transparent 100%)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '8px' }}>
          <button onClick={() => navigate(-1)} style={{ background: 'rgba(255,255,255,0.05)', border: 'none', color: '#fff', width: '40px', height: '40px', borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
            <ArrowLeft size={20} />
          </button>
          <HelpCircle size={24} color="var(--accent)" />
          <h1 style={{ fontFamily: 'Outfit', fontSize: '32px', fontWeight: 800, color: '#fff' }}>Help & Feedback</h1>
        </div>
        <p style={{ color: '#71717a', fontSize: '14px', fontWeight: 500, marginLeft: '56px' }}>We're here to help</p>
      </div>

      <div style={{ padding: '0 24px 80px' }}>
        <Section title="Frequently Asked Questions">
          <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px', background: 'transparent', border: 'none' }}>
            {FAQS.map((item, idx) => (
              <FaqItem
                key={idx}
                item={item}
                isOpen={openIdx === idx}
                onToggle={() => setOpenIdx(openIdx === idx ? null : idx)}
              />
            ))}
          </div>
        </Section>

        <Section title="Contact Us">
          <Row
            icon={<Mail size={18} />}
            title="Email Support"
            description="support@bingo.app"
            right={<ExternalLink size={16} color="#71717a" />}
            onClick={() => window.location.href = 'mailto:support@bingo.app'}
          />
          <Row
            icon={<MessageSquare size={18} />}
            title="Send Feedback"
            description="Tell us what you love or what we can improve"
            onClick={() => setShowFeedback(true)}
          />
          <Row
            icon={<Bug size={18} />}
            title="Report a Bug"
            description="Help us fix issues faster with detailed reports"
            onClick={() => {
              setFeedbackType('bug');
              setShowFeedback(true);
            }}
          />
          <Row
            icon={<Star size={18} />}
            title="Rate BINGO"
            description="Leave a review on the App Store / Play Store"
            onClick={() => window.open('https://binggoo.app', '_blank')}
          />
        </Section>

        <Section title="Legal">
          <Row
            icon={<Shield size={18} />}
            title="Privacy Policy"
            description="Read our privacy policy"
            right={<ExternalLink size={16} color="#71717a" />}
            onClick={() => window.open('https://binggoo.app/privacy', '_blank')}
          />
          <Row
            icon={<Shield size={18} />}
            title="Terms of Service"
            description="Read our terms of service"
            right={<ExternalLink size={16} color="#71717a" />}
            onClick={() => window.open('https://binggoo.app/terms', '_blank')}
          />
        </Section>
      </div>

      {showFeedback && (
        <div
          className="modal-overlay"
          style={{ zIndex: 100000, alignItems: 'flex-end', padding: 0 }}
          onClick={(e) => { if (e.target === e.currentTarget) setShowFeedback(false); }}
        >
          <div
            className="modal-content animate-fade-up"
            style={{
              width: '100%',
              maxWidth: 'none',
              borderRadius: '32px 32px 0 0',
              background: 'linear-gradient(to bottom, #1c1b1b, #000)',
              padding: '24px 0 40px',
              border: '1px solid rgba(255,255,255,0.05)'
            }}
          >
            <div style={{ width: '40px', height: '4px', background: 'rgba(255,255,255,0.1)', borderRadius: '2px', margin: '0 auto 20px' }} />
            <div style={{ padding: '0 24px', marginBottom: '20px' }}>
              <h3 className="modal-title" style={{ fontSize: '22px', textAlign: 'left', marginBottom: '4px' }}>Send Feedback</h3>
              <p style={{ color: '#71717a', fontSize: '13px', margin: 0 }}>We read every message</p>
            </div>

            <div style={{ padding: '0 24px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', gap: '6px' }}>
                {[
                  { value: 'general', label: 'General' },
                  { value: 'bug', label: 'Bug' },
                  { value: 'idea', label: 'Idea' }
                ].map(opt => {
                  const active = feedbackType === opt.value;
                  return (
                    <button
                      key={opt.value}
                      onClick={() => setFeedbackType(opt.value)}
                      style={{
                        flex: 1,
                        padding: '10px',
                        background: active ? 'var(--accent)' : 'rgba(255,255,255,0.05)',
                        color: active ? '#fff' : '#a1a1aa',
                        border: '1px solid ' + (active ? 'var(--accent)' : 'rgba(255,255,255,0.1)'),
                        borderRadius: '10px',
                        fontSize: '13px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        textTransform: 'capitalize'
                      }}
                    >{opt.label}</button>
                  );
                })}
              </div>

              <textarea
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                placeholder="Tell us what's on your mind..."
                rows={5}
                style={{
                  width: '100%',
                  background: 'rgba(255,255,255,0.05)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  borderRadius: '14px',
                  color: '#fff',
                  padding: '14px',
                  fontSize: '14px',
                  resize: 'none',
                  fontFamily: 'inherit',
                  boxSizing: 'border-box'
                }}
              />

              <button
                onClick={handleSendFeedback}
                disabled={!feedback.trim() || feedbackSent}
                style={{
                  padding: '14px',
                  borderRadius: '14px',
                  background: feedbackSent ? 'rgba(34,197,94,0.2)' : 'var(--accent)',
                  color: '#fff',
                  border: 'none',
                  fontSize: '15px',
                  fontWeight: 700,
                  cursor: feedback.trim() && !feedbackSent ? 'pointer' : 'not-allowed',
                  opacity: feedback.trim() ? 1 : 0.5
                }}
              >
                {feedbackSent ? 'Opening mail app...' : 'Send via Email'}
              </button>

              <button
                onClick={() => setShowFeedback(false)}
                style={{
                  padding: '12px',
                  borderRadius: '12px',
                  background: 'transparent',
                  border: '1px solid rgba(255,255,255,0.1)',
                  color: '#a1a1aa',
                  fontSize: '14px',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
