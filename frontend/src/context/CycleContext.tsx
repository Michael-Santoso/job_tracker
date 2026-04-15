"use client";

import { createContext, useContext, useState, useEffect, useCallback, ReactNode } from "react";
import type { JobCycle } from "@/types";
import { fetchActiveCycle, activateCycle, deactivateCycle } from "@/lib/api";
import { useUser } from "@/lib/useUser";

interface CycleContextValue {
  activeCycle: JobCycle | null;
  loading: boolean;
  setActiveCycle: (cycle: JobCycle | null) => Promise<void>;
  startDate: string | undefined;
  endDate: string | undefined;
  isStale: boolean;          // end_date is >14 days in the past
  cycleSuffix: string;       // SWR cache key suffix based on active cycle
}

const CycleContext = createContext<CycleContextValue>({
  activeCycle: null,
  loading: true,
  setActiveCycle: async () => {},
  startDate: undefined,
  endDate: undefined,
  isStale: false,
  cycleSuffix: "",
});

export function CycleProvider({ children }: { children: ReactNode }) {
  const user = useUser();
  const [activeCycle, _setActiveCycle] = useState<JobCycle | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    fetchActiveCycle()
      .then((c) => _setActiveCycle(c))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [user]);

  const setActiveCycle = useCallback(async (cycle: JobCycle | null) => {
    if (cycle) {
      await activateCycle(cycle.id);
      _setActiveCycle(cycle);
    } else {
      await deactivateCycle();
      _setActiveCycle(null);
    }
  }, []);

  const startDate = activeCycle?.start_date;
  const endDate = activeCycle?.end_date;

  const isStale = activeCycle
    ? new Date(activeCycle.end_date) < new Date(Date.now() - 14 * 24 * 60 * 60 * 1000)
    : false;

  const cycleSuffix = activeCycle ? `-cycle-${activeCycle.id}` : "";

  return (
    <CycleContext.Provider value={{ activeCycle, loading, setActiveCycle, startDate, endDate, isStale, cycleSuffix }}>
      {children}
    </CycleContext.Provider>
  );
}

export function useCycle() {
  return useContext(CycleContext);
}
