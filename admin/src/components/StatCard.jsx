import React from 'react';
import { motion } from 'framer-motion';
import { TrendingUp, TrendingDown } from 'lucide-react';

export default function StatCard({ label, value, icon: Icon, trend, trendValue, color }) {
  const isPositive = trend === 'up';
  
  return (
    <motion.div 
      whileHover={{ y: -5 }}
      className="glass-panel p-4 sm:p-6 flex flex-col relative overflow-hidden group"
    >
      <div 
        className="absolute -right-4 -top-4 w-24 h-24 rounded-full opacity-5 blur-2xl group-hover:opacity-10 transition-opacity"
        style={{ background: color || 'var(--accent)' }}
      />
      
      <div className="flex justify-between items-start mb-4">
        <div 
          className="w-12 h-12 rounded-2xl flex items-center justify-center"
          style={{ background: `${color}15` || 'var(--accent-soft)', color: color || 'var(--accent)' }}
        >
          <Icon size={24} />
        </div>
        
        {trendValue && (
          <div className={`flex items-center gap-1 text-xs font-bold ${isPositive ? 'text-success' : 'text-danger'}`}>
            {isPositive ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
            {trendValue}
          </div>
        )}
      </div>

      <div>
        <h4 className="text-text-muted text-xs font-bold tracking-widest uppercase mb-1">{label}</h4>
        <div className="flex items-baseline gap-2">
          <span className="text-3xl font-black font-heading tracking-tighter">
            {typeof value === 'number' ? value.toLocaleString() : value}
          </span>
        </div>
      </div>

      <div className="mt-4 w-full h-1 bg-white/5 rounded-full overflow-hidden">
        <motion.div 
          initial={{ width: 0 }}
          animate={{ width: '70%' }}
          transition={{ duration: 1, ease: "easeOut" }}
          className="h-full"
          style={{ background: color || 'var(--accent)' }}
        />
      </div>


    </motion.div>
  );
}
