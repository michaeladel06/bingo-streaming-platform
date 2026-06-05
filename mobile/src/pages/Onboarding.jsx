import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import Lottie from 'lottie-react';
import { DotLottieReact } from '@lottiefiles/dotlottie-react';
import { useNavigate } from 'react-router-dom';
import { Preferences } from '@capacitor/preferences';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { ChevronRight } from 'lucide-react';
import { useAppStore } from '../store/appStore';
import BingoLogo from '../components/BingoLogo';

const onboardingData = [
  {
    id: 1,
    title: "Welcome to Bingo",
    subtitle: "Your ultimate movies & series experience",
    lottieUrl: "https://lottie.host/d4e18ce7-ccf5-453f-b0d0-bcbd76be458b/LPqgQbSGJg.lottie",
    bgColor: "#000000"
  },
  {
    id: 2,
    title: "Fast Streaming",
    subtitle: "Watch instantly with high performance and no lag",
    lottieUrl: "https://lottie.host/d81d766f-39a6-4da7-b750-0ec5b2202449/AOfcS3Z9cm.lottie",
    bgColor: "#000000"
  },
  {
    id: 3,
    title: "Premium Experience",
    subtitle: "Get exclusive access to the latest releases and premium content",
    lottieUrl: "https://lottie.host/b215895c-9317-4bcd-ba85-0afef754c087/A9563hYaPp.lottie",
    bgColor: "#000000"
  },
  {
    id: 4,
    title: "Endless Entertainment",
    subtitle: "Explore thousands of movies & series with ease",
    lottieUrl: "https://lottie.host/97a0f95c-9e87-41c5-9211-f84bac0943e1/XYsrTNtNyX.lottie",
    bgColor: "#000000"
  }
];

// Sophisticated loader for onboarding
const OnboardingLoader = () => (
  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
    <div className="premium-loader" style={{ scale: '0.7' }}></div>
    <span style={{ fontSize: '10px', color: 'rgba(255,255,255,0.3)', letterSpacing: '2px', fontWeight: 700 }}>LOADING EXPERIENCE</span>
  </div>
);

const OnboardingSlide = ({ data, index, prefetchedAnimation }) => {
  const [animationData, setAnimationData] = useState(prefetchedAnimation || null);
  const isDotLottie = data.lottieUrl.endsWith('.lottie');

  useEffect(() => {
    if (prefetchedAnimation) {
        setAnimationData(prefetchedAnimation);
        return;
    }
    if (isDotLottie) return; 

    let isMounted = true;
    const fetchLottie = async () => {
      try {
        const response = await fetch(data.lottieUrl);
        const json = await response.json();
        if (isMounted) setAnimationData(json);
      } catch (error) {
        console.error("Lottie load error:", error);
      }
    };
    fetchLottie();
    return () => { isMounted = false; };
  }, [data.lottieUrl, isDotLottie, prefetchedAnimation]);

  return (
    <motion.div
      key={`slide-${index}`}
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      transition={{ duration: 0.25, ease: "easeOut" }}
      className="onboarding-slide"
      style={{ position: 'relative', zIndex: 10, width: '100%' }}
    >
      <motion.div
        className="onboarding-lottie-wrap"
        initial={{ scale: 0.7, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ delay: 0.1, type: "spring", stiffness: 200 }}
        style={{ marginBottom: index === 0 ? '20px' : '40px' }}
      >
        {isDotLottie ? (
          <DotLottieReact
            key={data.lottieUrl}
            src={data.lottieUrl}
            loop
            autoplay
            className="lottie-animation"
            style={{ width: 280, height: 280 }}
          />
        ) : animationData ? (
          <Lottie
            key={data.lottieUrl}
            animationData={animationData}
            loop={true}
            className="lottie-animation"
          />
        ) : (
          <OnboardingLoader />
        )}
      </motion.div>

      {index === 0 && (
        <motion.div
            initial={{ y: 20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.4 }}
            style={{ marginBottom: '30px' }}
        >
            <BingoLogo size={40} fontSize={32} />
        </motion.div>
      )}

      <motion.div
        initial="hidden"
        animate="visible"
        exit="exit"
        variants={{
          hidden: { opacity: 0 },
          visible: {
            opacity: 1,
            transition: {
              staggerChildren: 0.08,
              delayChildren: index === 0 ? 0.6 : 0.2
            }
          },
          exit: {
            opacity: 0,
            transition: {
              staggerChildren: 0.05,
              staggerDirection: -1
            }
          }
        }}
      >
        <motion.h1
          className="onboarding-title"
          style={{ fontSize: index === 0 ? '36px' : '32px' }}
          variants={{
            hidden: {
              y: 30,
              opacity: 0,
              filter: 'blur(10px)',
              letterSpacing: '-1px'
            },
            visible: {
              y: 0,
              opacity: 1,
              filter: 'blur(0px)',
              letterSpacing: '1px',
              transition: {
                type: "spring",
                stiffness: 120,
                damping: 14
              }
            },
            exit: {
              y: -30,
              opacity: 0,
              filter: 'blur(10px)',
              transition: { duration: 0.3 }
            }
          }}
        >
          {data.title}
        </motion.h1>

        <motion.p
          className="onboarding-subtitle"
          variants={{
            hidden: { y: 20, opacity: 0, filter: 'blur(5px)' },
            visible: {
              y: 0,
              opacity: 1,
              filter: 'blur(0px)',
              transition: { duration: 0.4 }
            },
            exit: {
              y: -20,
              opacity: 0,
              filter: 'blur(5px)',
              transition: { duration: 0.3 }
            }
          }}
        >
          {data.subtitle}
        </motion.p>
      </motion.div>
    </motion.div>
  );
};

export default function Onboarding() {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [prefetchedData, setPrefetchedData] = useState({});
  const [isReady, setIsReady] = useState(false);
  const navigate = useNavigate();
  const { setShowOnboarding } = useAppStore();

  // Prefetch all Lottie animations in the background
  useEffect(() => {
    let mounted = true;
    const prefetch = async () => {
      const results = {};
      // Fetch only non-dotLottie files (others handled by component)
      onboardingData.forEach(async (item) => {
        if (item.lottieUrl.endsWith('.lottie')) return;
        try {
          const res = await fetch(item.lottieUrl);
          const json = await res.json();
          if (mounted) setPrefetchedData(prev => ({ ...prev, [item.id]: json }));
        } catch (e) { }
      });
    };
    prefetch();
    return () => { mounted = false; };
  }, []);

  const handleNext = () => {
    try {
      Haptics.impact({ style: ImpactStyle.Medium });
    } catch (e) { }

    if (currentIndex < onboardingData.length - 1) {
      setCurrentIndex(currentIndex + 1);
    } else {
      completeOnboarding();
    }
  };

  const handleSkip = () => {
    try {
      Haptics.impact({ style: ImpactStyle.Light });
    } catch (e) { }
    completeOnboarding();
  };

  const completeOnboarding = async () => {
    try {
      await Preferences.set({ key: 'hasSeenOnboarding', value: 'true' });
      console.log("Onboarding marked as seen");
    } catch (e) { }
    setShowOnboarding(false);
    navigate('/', { replace: true });
  };

  const currentData = onboardingData[currentIndex];

  return (
    <div className="onboarding-container" style={{ backgroundColor: currentData.bgColor }}>
      <div className="onboarding-bg-decor">
        <div className="bg-circle circle-1" />
        <div className="bg-circle circle-2" />
      </div>

      <motion.button
        className="onboarding-skip"
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.95 }}
        onClick={handleSkip}
      >
        Skip
      </motion.button>

      <div className="onboarding-content" style={{ position: 'relative' }}>
        <AnimatePresence mode="wait">
          <OnboardingSlide
            key={`slide-${currentIndex}`}
            data={onboardingData[currentIndex]}
            index={currentIndex}
            prefetchedAnimation={prefetchedData[onboardingData[currentIndex].id]}
          />
        </AnimatePresence>
      </div>

      <div className="onboarding-footer">
        <div className="onboarding-dots">
          {onboardingData.map((_, index) => (
            <div
              key={index}
              className={`onboarding-dot ${index === currentIndex ? 'active' : ''}`}
            />
          ))}
        </div>

        <motion.button
          className="onboarding-next-btn"
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          onClick={handleNext}
        >
          {currentIndex === onboardingData.length - 1 ? "Get Started" : <>Next <ChevronRight size={20} /></>}
        </motion.button>
      </div>
    </div>
  );
}
