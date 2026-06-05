import React, { useState } from 'react';
import { 
  PlayCircle, Plus, Search, Filter, 
  MoreVertical, Star, Calendar, Clock, 
  Layers, Tv, Film, Eye, Edit2, Trash2
} from 'lucide-react';
import { motion } from 'framer-motion';

const mockContent = [
  { id: 1, title: "Deadpool & Wolverine", type: "Movie", genre: "Action, Comedy", year: "2024", rating: "4.8", views: "1.2M", status: "Featured", poster: "https://image.tmdb.org/t/p/w500/8cdWjvZQUmOZp9vTDYmo40W0Zoi.jpg" },
  { id: 2, title: "The Boys", type: "Series", genre: "Sci-Fi, Action", year: "2024", rating: "4.9", views: "2.4M", status: "Trending", poster: "https://image.tmdb.org/t/p/w500/781tYvSsh9XidOshzO9uYmQE97i.jpg" },
  { id: 3, title: "Inside Out 2", type: "Movie", genre: "Animation, Family", year: "2024", rating: "4.7", views: "980k", status: "Active", poster: "https://image.tmdb.org/t/p/w500/vpnVM9B6NMmQpWeZvzLv1oYKyCq.jpg" },
  { id: 4, title: "House of the Dragon", type: "Series", genre: "Fantasy, Drama", year: "2024", rating: "4.6", views: "3.1M", status: "Featured", poster: "https://image.tmdb.org/t/p/w500/76M96m8pT6uC9pWp1oYKyCq.jpg" },
];

export default function ContentManager() {
  const [activeType, setActiveType] = useState('All');
  
  return (
    <div className="flex flex-col gap-8 pb-10">
      <header className="flex justify-between items-end">
        <div>
          <h2 className="text-3xl font-black font-heading tracking-tighter mb-2">Content Studio</h2>
          <p className="text-text-muted text-sm font-medium">Manage movies, series, and global streaming library.</p>
        </div>
        <button className="bg-accent px-6 py-3 rounded-2xl text-sm font-bold accent-glow flex items-center gap-2">
          <Plus size={18} />
          Add New Content
        </button>
      </header>

      <div className="flex flex-col md:flex-row gap-4 items-center">
        <div className="flex bg-white/5 p-1 rounded-2xl border border-white/5">
          {['All', 'Movies', 'Series', 'Anime'].map(type => (
            <button 
              key={type}
              onClick={() => setActiveType(type)}
              className={`px-6 py-2 rounded-xl text-xs font-bold transition-all ${activeType === type ? 'bg-accent text-white accent-glow' : 'text-text-dim hover:text-white'}`}
            >
              {type}
            </button>
          ))}
        </div>
        <div className="flex-1 relative group">
           <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-text-dim group-focus-within:text-accent transition-colors" size={18} />
           <input 
             type="text" 
             placeholder="Search titles, directors, or cast..."
             className="w-full bg-white/5 border border-border rounded-2xl py-3 pl-12 pr-4 text-sm font-semibold outline-none focus:border-accent/50 focus:bg-white/10 transition-all"
           />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {mockContent.map((item) => (
          <motion.div 
            key={item.id}
            whileHover={{ y: -8 }}
            className="glass-panel overflow-hidden group relative"
          >
            <div className="aspect-[2/3] relative">
              <img src={item.poster} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700" alt={item.title} />
              <div className="absolute inset-0 bg-gradient-to-t from-bg-dark via-transparent to-transparent opacity-90" />
              
              <div className="absolute top-4 right-4 flex flex-col gap-2 opacity-0 group-hover:opacity-100 translate-x-4 group-hover:translate-x-0 transition-all duration-300">
                <button className="w-10 h-10 rounded-xl bg-white/10 backdrop-blur-md border border-white/20 flex items-center justify-center text-white hover:bg-accent transition-colors">
                  <Edit2 size={16} />
                </button>
                <button className="w-10 h-10 rounded-xl bg-white/10 backdrop-blur-md border border-white/20 flex items-center justify-center text-white hover:bg-danger transition-colors">
                  <Trash2 size={16} />
                </button>
              </div>

              <div className="absolute bottom-4 left-4 right-4">
                 <div className="flex items-center gap-2 mb-2">
                   <span className="text-[9px] font-black uppercase tracking-[2px] bg-accent px-2 py-0.5 rounded text-white">{item.type}</span>
                   <span className="text-[9px] font-black uppercase tracking-[2px] bg-white/20 backdrop-blur-md px-2 py-0.5 rounded text-white">{item.status}</span>
                 </div>
                 <h4 className="font-heading font-black text-white text-lg tracking-tight leading-tight line-clamp-2">{item.title}</h4>
              </div>
            </div>

            <div className="p-5 flex items-center justify-between">
               <div className="flex items-center gap-3">
                 <div className="flex items-center gap-1 text-warning">
                   <Star size={12} fill="currentColor" />
                   <span className="text-[11px] font-black">{item.rating}</span>
                 </div>
                 <div className="flex items-center gap-1 text-text-dim">
                   <Eye size={12} />
                   <span className="text-[11px] font-black">{item.views}</span>
                 </div>
               </div>
               <span className="text-[10px] font-bold text-text-dim uppercase tracking-widest">{item.year}</span>
            </div>
          </motion.div>
        ))}
      </div>

      <div className="glass-panel p-8">
         <div className="flex justify-between items-center mb-8">
           <h3 className="text-lg font-black font-heading tracking-tight flex items-center gap-2">
             <Layers size={20} className="text-accent" />
             LIBRARY DISTRIBUTION
           </h3>
         </div>
         <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
            <CategoryStat label="Movies" count="1,240" color="#3b82f6" icon={Film} />
            <CategoryStat label="Series" count="850" color="#e50914" icon={Tv} />
            <CategoryStat label="Anime" count="420" color="#22c55e" icon={PlayCircle} />
            <CategoryStat label="Featured" count="42" color="#f59e0b" icon={Star} />
         </div>
      </div>

      <style>{`
        .bg-bg-dark { background: var(--bg-dark); }
        .text-warning { color: var(--warning); }
        .text-danger { color: var(--danger); }
      `}</style>
    </div>
  );
}

function CategoryStat({ label, count, color, icon: Icon }) {
  return (
    <div className="p-6 rounded-2xl bg-white/2 border border-white/5 flex flex-col items-center text-center">
       <div className="w-12 h-12 rounded-xl flex items-center justify-center mb-4" style={{ background: `${color}15`, color }}>
         <Icon size={24} />
       </div>
       <p className="text-2xl font-black font-heading tracking-tighter mb-1">{count}</p>
       <p className="text-[10px] font-bold text-text-dim uppercase tracking-widest">{label}</p>
    </div>
  );
}
