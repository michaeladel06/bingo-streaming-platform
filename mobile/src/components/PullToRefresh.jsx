import React, { useState, useRef, useEffect, forwardRef } from 'react';

const PullToRefresh = forwardRef(({ onRefresh, children, className, style }, ref) => {
  const [pullDistance, setPullDistance] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const startYRef = useRef(null);
  const currentYRef = useRef(null);
  const localRef = useRef(null);
  
  // Use provided ref or fallback to localRef
  const containerRef = typeof ref === 'function' ? (node) => { localRef.current = node; ref(node); } : (ref || localRef);
  
  const getContainer = () => typeof ref === 'object' && ref !== null ? ref.current : localRef.current;
  
  const MAX_PULL = 80;
  
  useEffect(() => {
    const el = getContainer();
    if (!el) return;
    
    const handleTouchStart = (e) => {
      if (el.scrollTop === 0 && !isRefreshing) {
        startYRef.current = e.touches[0].clientY;
      } else {
        startYRef.current = null;
      }
    };
    
    const handleTouchMove = (e) => {
      if (startYRef.current === null || isRefreshing) return;
      currentYRef.current = e.touches[0].clientY;
      
      const diff = currentYRef.current - startYRef.current;
      
      if (diff > 0) {
        setPullDistance(Math.min(diff * 0.4, MAX_PULL)); 
      }
    };
    
    const handleTouchEnd = async () => {
      if (startYRef.current === null || isRefreshing) return;
      
      if (pullDistance > MAX_PULL * 0.8) {
        setIsRefreshing(true);
        setPullDistance(MAX_PULL * 0.6); 
        
        try {
          if (onRefresh) await onRefresh();
        } catch (error) {
          console.error("Refresh failed", error);
        } finally {
          setIsRefreshing(false);
          setPullDistance(0);
        }
      } else {
        setPullDistance(0);
      }
      
      startYRef.current = null;
      currentYRef.current = null;
    };
    
    el.addEventListener('touchstart', handleTouchStart, { passive: true });
    el.addEventListener('touchmove', handleTouchMove, { passive: true });
    el.addEventListener('touchend', handleTouchEnd, { passive: true });
    
    return () => {
      el.removeEventListener('touchstart', handleTouchStart);
      el.removeEventListener('touchmove', handleTouchMove);
      el.removeEventListener('touchend', handleTouchEnd);
    };
  }, [isRefreshing, pullDistance, onRefresh, ref]);

  return (
    <div 
      ref={containerRef} 
      className={className}
      style={{ 
        height: '100%', 
        overflowY: 'auto',
        overflowX: 'hidden',
        WebkitOverflowScrolling: 'touch',
        ...style
      }}
    >
      <div 
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: '100%',
          height: `${pullDistance}px`,
          overflow: 'hidden',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'linear-gradient(to bottom, rgba(0,0,0,0.6), transparent)',
          zIndex: 10,
          pointerEvents: 'none',
          transition: isRefreshing ? 'height 0.3s cubic-bezier(0.4, 0, 0.2, 1)' : pullDistance === 0 ? 'height 0.3s' : 'none'
        }}
      >
        {(pullDistance > 0 || isRefreshing) && (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '40px',
            height: '40px',
            borderRadius: '50%',
            background: 'rgba(20, 20, 20, 0.9)',
            boxShadow: isRefreshing ? '0 0 15px rgba(229,9,20,0.3)' : '0 4px 12px rgba(0,0,0,0.5)',
            border: '1px solid rgba(255,255,255,0.05)',
            transform: `scale(${isRefreshing ? 1 : Math.min(pullDistance / 50, 1)}) translateY(${isRefreshing ? 0 : (50 - pullDistance) * 0.5}px)`,
            opacity: Math.min(pullDistance / 30, 1),
            transition: isRefreshing ? 'all 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275)' : 'none'
          }}>
            <div style={{
              width: '20px', 
              height: '20px',
              border: '2px solid rgba(229,9,20,0.2)',
              borderTop: '2px solid #e50914',
              borderRadius: '50%',
              animation: isRefreshing ? 'spin 0.8s cubic-bezier(0.4, 0, 0.2, 1) infinite' : 'none',
              transform: !isRefreshing ? `rotate(${pullDistance * 5}deg)` : 'none'
            }} />
          </div>
        )}
      </div>
      <div style={{ 
        transform: `translateY(${pullDistance}px)`,
        transition: isRefreshing || pullDistance === 0 ? 'transform 0.3s' : 'none',
        position: 'relative',
        width: '100%',
        minHeight: '100%'
      }}>
        {children}
      </div>
    </div>
  );
});

export default PullToRefresh;
