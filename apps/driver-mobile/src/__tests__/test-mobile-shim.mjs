import Module from 'node:module';

// Shim native Expo modules that are unavailable in Node.js unit test runs.
const originalLoad = Module._load;

Module._load = function patchedLoad(request, parent, isMain) {
  if (request === 'expo-secure-store') {
    return {
      AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 0,
      isAvailableAsync: async () => false,
      getItemAsync: async () => null,
      setItemAsync: async () => {},
      deleteItemAsync: async () => {},
    };
  }
  if (request === 'expo-constants') {
    return { default: { expoConfig: { version: '1.0.0' } }, expoConfig: { version: '1.0.0' } };
  }
  if (request === 'expo-device') {
    return { modelName: 'TestDevice', deviceName: 'TestDevice' };
  }
  if (request === 'react-native') {
    return {
      Platform: {
        OS: 'android',
        select: (obj) => obj.android ?? obj.default,
      },
      AppState: {
        currentState: 'active',
        addEventListener: () => ({ remove: () => {} }),
      },
    };
  }
  if (request === 'expo-location') {
    return {
      Accuracy: { High: 4 },
      hasStartedLocationUpdatesAsync: async () => false,
      startLocationUpdatesAsync: async () => {},
      stopLocationUpdatesAsync: async () => {},
      hasServicesEnabledAsync: async () => true,
      getForegroundPermissionsAsync: async () => ({ granted: false, canAskAgain: true }),
      getBackgroundPermissionsAsync: async () => ({ granted: false, canAskAgain: true }),
      requestForegroundPermissionsAsync: async () => ({ granted: false, canAskAgain: true }),
      requestBackgroundPermissionsAsync: async () => ({ granted: false, canAskAgain: true }),
      watchPositionAsync: async () => ({ remove: () => {} }),
    };
  }
  if (request === 'expo-task-manager') {
    return {
      isTaskDefined: () => false,
      defineTask: () => {},
    };
  }
  if (request === 'expo-file-system') {
    class MockExpoFile {
      constructor(uri) {
        this.uri = uri;
        const factory = globalThis.__mockExpoFileFactory;
        const state =
          typeof factory === 'function'
            ? factory(uri)
            : {
                exists: true,
                size: 1024,
                bytes: async () => new Uint8Array([0xff, 0xd8, 0xff, 0xe0]),
              };
        this._state = state;
      }
      get exists() {
        if (typeof this._state.exists === 'function') return this._state.exists();
        return this._state.exists;
      }
      get size() {
        if (typeof this._state.size === 'function') return this._state.size();
        return this._state.size;
      }
      async bytes() {
        if (typeof this._state.bytes === 'function') return this._state.bytes();
        return this._state.bytes;
      }
    }
    return { File: MockExpoFile };
  }
  if (request === 'expo-notifications') {
    return {
      AndroidImportance: { HIGH: 4 },
      setNotificationHandler: () => {},
      setNotificationChannelAsync: async () => null,
      getPermissionsAsync: async () => ({
        granted: false,
        status: 'undetermined',
        canAskAgain: true,
      }),
      requestPermissionsAsync: async () => ({
        granted: false,
        status: 'denied',
        canAskAgain: true,
      }),
      getExpoPushTokenAsync: async () => ({ data: '' }),
      addNotificationReceivedListener: () => ({ remove: () => {} }),
      addNotificationResponseReceivedListener: () => ({ remove: () => {} }),
      addPushTokenListener: () => ({ remove: () => {} }),
      getLastNotificationResponseAsync: async () => null,
    };
  }
  return originalLoad.apply(this, [request, parent, isMain]);
};
