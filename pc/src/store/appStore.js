import { create } from 'zustand';

export const useAppStore = create((set) => ({
  showOnboarding: false,
  setShowOnboarding: (val) => set({ showOnboarding: val }),
  appUpdateRequired: false,
  setAppUpdateRequired: (val) => set({ appUpdateRequired: val }),
}));
