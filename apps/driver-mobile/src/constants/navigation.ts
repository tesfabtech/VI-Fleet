export interface DriverTabDefinition {
  name: 'requests' | 'history' | 'index' | 'trips' | 'profile';
  title: string;
  iosIcon: string;
  androidIcon: string;
  isPrimaryCenter?: boolean;
}

/**
 * Exact 5-tab bottom navigation order (Dashboard centered at index 2).
 */
export const DRIVER_TABS: readonly DriverTabDefinition[] = [
  {
    name: 'requests',
    title: 'Request',
    iosIcon: 'doc.text.fill',
    androidIcon: 'assignment',
  },
  {
    name: 'history',
    title: 'History',
    iosIcon: 'clock.arrow.circlepath',
    androidIcon: 'history',
  },
  {
    name: 'index',
    title: 'Dashboard',
    iosIcon: 'square.grid.2x2.fill',
    androidIcon: 'dashboard',
    isPrimaryCenter: true,
  },
  {
    name: 'trips',
    title: 'Trip',
    iosIcon: 'map.fill',
    androidIcon: 'route',
  },
  {
    name: 'profile',
    title: 'Profile',
    iosIcon: 'person.crop.circle.fill',
    androidIcon: 'person',
  },
] as const;
