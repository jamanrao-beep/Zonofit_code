import { create } from 'zustand';

interface FeatureState {
  votes: Record<string, boolean>; // featureId -> hasVoted
  notifications: Record<string, boolean>; // featureId -> hasNotified
  toggleVote: (featureId: string) => void;
  toggleNotify: (featureId: string) => void;
}

export const useFeatureStore = create<FeatureState>((set) => ({
  votes: {},
  notifications: {},
  toggleVote: (featureId) => set((state) => ({
    votes: {
      ...state.votes,
      [featureId]: !state.votes[featureId]
    }
  })),
  toggleNotify: (featureId) => set((state) => ({
    notifications: {
      ...state.notifications,
      [featureId]: !state.notifications[featureId]
    }
  }))
}));
