import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export const useAdminStore = create(
  persist(
    (set) => ({
      user: null,
      isAuthenticated: false,
      permissions: [],
      theme: 'dark',
      notifications: [],
      
      setAuth: (user, permissions) => set({ 
        user, 
        isAuthenticated: !!user,
        permissions: permissions || [] 
      }),
      
      logout: () => set({ 
        user: null, 
        isAuthenticated: false, 
        permissions: [] 
      }),
      
      addNotification: (note) => set((state) => ({
        notifications: [
          { id: Date.now(), timestamp: new Date(), ...note },
          ...state.notifications.slice(0, 49)
        ]
      })),
      
      clearNotifications: () => set({ notifications: [] }),
    }),
    {
      name: 'BINGO-admin-storage',
    }
  )
);
