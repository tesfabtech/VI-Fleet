import { useCallback, useEffect, useState } from 'react';

import { trackingController } from '@/services/tracking-controller';
import type { TrackingStatusSnapshot } from '@/types/tracking';

export function useTripTrackingStatus() {
  const [status, setStatus] = useState<TrackingStatusSnapshot>(() =>
    trackingController.getSnapshot(),
  );

  useEffect(() => {
    const unsubscribe = trackingController.subscribe(setStatus);
    void trackingController.refreshSnapshot();
    return unsubscribe;
  }, []);

  const pause = useCallback(() => {
    void trackingController.pauseTracking();
  }, []);

  const resume = useCallback(() => {
    void trackingController.resumeTracking();
  }, []);

  const syncNow = useCallback(() => {
    void trackingController.triggerSyncNow();
  }, []);

  const requestPermissions = useCallback(() => {
    void trackingController.requestPermissionUpgrade();
  }, []);

  return {
    status,
    pause,
    resume,
    syncNow,
    requestPermissions,
  };
}
