"use client";

import { create } from "zustand";

interface ServerStatusState {
  /** An API call has been waiting long enough that the server is likely asleep. */
  waking: boolean;
  setWaking: (waking: boolean) => void;
}

export const useServerStatus = create<ServerStatusState>((set) => ({
  waking: false,
  setWaking: (waking) => set({ waking }),
}));
