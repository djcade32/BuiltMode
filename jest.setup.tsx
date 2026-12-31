// ======================
// Storage
// ======================

jest.mock("react-native-keyboard-controller", () =>
  require("react-native-keyboard-controller/jest"),
);

jest.mock("react-native-mmkv", () => {
  const store = new Map<string, string>();
  const resetMockStore = () => store.clear();

  return {
    __resetMockStore: resetMockStore,
    createMMKV: () => ({
      set: (key: string, value: string | number | boolean) => {
        store.set(key, String(value));
      },
      getString: (key: string) => {
        return store.has(key) ? store.get(key)! : undefined;
      },
      getNumber: (key: string) => {
        const value = store.get(key);
        return value != null ? Number(value) : undefined;
      },
      getBoolean: (key: string) => {
        const value = store.get(key);
        return value != null ? value === "true" : undefined;
      },
      delete: (key: string) => {
        store.delete(key);
      },
      clearAll: () => {
        store.clear();
      },
      contains: (key: string) => store.has(key),
    }),
  };
});

jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

// ======================
// UI / Expo
// ======================

// Home Screen widgets need a native module that tests don't have.
jest.mock("@/services/widgets/home-widget-service", () => ({
  refreshHomeWidgets: jest.fn(),
  clearHomeWidgets: jest.fn(),
}));

jest.mock("@expo/vector-icons", () => ({
  MaterialIcons: "MaterialIcons",
  MaterialCommunityIcons: "MaterialCommunityIcons",
  Entypo: "Entypo",
  FontAwesome6: "FontAwesome6",
  FontAwesome5: "FontAwesome5",
  Ionicons: "Ionicons",
}));

jest.mock("expo-router", () => ({
  router: {
    back: jest.fn(),
    push: jest.fn(),
    replace: jest.fn(),
  },
  useLocalSearchParams: jest.fn(() => ({})),
  useRouter: () => ({
    back: jest.fn(),
    push: jest.fn(),
    replace: jest.fn(),
  }),
}));

// Tours are visual-only: render targets as plain children and never start a tour in tests.
jest.mock("@wrack/react-native-tour-guide", () => ({
  TourGuideProvider: ({ children }: { children: React.ReactNode }) => children,
  TourGuideOverlay: () => null,
  TourTarget: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock("@/hooks/tours/useFirstVisitTour", () => ({
  useFirstVisitTour: jest.fn(),
}));

jest.mock("uuid", () => ({
  v4: jest.fn(() => "mock-uuid"),
}));

// Components can read safe-area insets without a SafeAreaProvider; they get zero insets.
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("react-native-safe-area-context/jest/mock").default,
);

// Bottom sheets render their content straight away. The library's mock never calls
// onDismiss, so make dismiss() close the sheet the way the real one does.
jest.mock("@gorhom/bottom-sheet", () => {
  const mock = jest.requireActual("@gorhom/bottom-sheet/mock");

  class BottomSheetModal extends mock.BottomSheetModal {
    dismiss() {
      super.dismiss();
      this.props.onDismiss?.();
    }
  }

  return { ...mock, BottomSheetModal };
});

// ======================
// Popup Menu (fixes your error)
// ======================

jest.mock("react-native-popup-menu", () => {
  const React = require("react");
  const { View, Pressable } = require("react-native");

  return {
    MenuProvider: ({ children }: any) => <View>{children}</View>,
    Menu: ({ children }: any) => <View>{children}</View>,
    MenuOptions: ({ children }: any) => <View>{children}</View>,
    MenuOption: ({ children, onSelect }: any) => (
      <Pressable onPress={onSelect}>{children}</Pressable>
    ),
    MenuTrigger: ({ children, onPress }: any) => (
      <Pressable onPress={onPress}>{children}</Pressable>
    ),
    renderers: {
      ContextMenu: "ContextMenu",
    },
  };
});

// ======================
// Firebase
// ======================

jest.mock("firebase/app", () => ({
  getApp: jest.fn(() => ({ name: "[DEFAULT]" })),
  getApps: jest.fn(() => []),
  initializeApp: jest.fn(() => ({ name: "[DEFAULT]" })),
}));

jest.mock("firebase/auth", () => ({
  getAuth: jest.fn(() => ({})),
  initializeAuth: jest.fn(() => ({})),
  getReactNativePersistence: jest.fn(() => ({})),
  connectAuthEmulator: jest.fn(),
  onAuthStateChanged: jest.fn(),
  signInWithEmailAndPassword: jest.fn(),
  createUserWithEmailAndPassword: jest.fn(),
  signOut: jest.fn(),
  sendPasswordResetEmail: jest.fn(),
  updateProfile: jest.fn(),
  GoogleAuthProvider: {
    credential: jest.fn(),
  },
  OAuthProvider: jest.fn(() => ({
    addScope: jest.fn(),
  })),
}));

jest.mock("firebase/firestore", () => ({
  getFirestore: jest.fn(() => ({})),
  connectFirestoreEmulator: jest.fn(),
  persistentLocalCache: jest.fn(),
  initializeFirestore: jest.fn(() => ({})),
  doc: jest.fn(),
  getDoc: jest.fn(),
  setDoc: jest.fn(),
  updateDoc: jest.fn(),
  addDoc: jest.fn(),
  collection: jest.fn(),
  getDocs: jest.fn(),
  serverTimestamp: jest.fn(() => "mock-server-timestamp"),
  query: jest.fn(),
  where: jest.fn(),
  orderBy: jest.fn(),
  limit: jest.fn(),
  runTransaction: jest.fn(),
  writeBatch: jest.fn(() => ({
    set: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    commit: jest.fn(),
  })),
  Timestamp: {
    now: jest.fn(() => ({ seconds: 0, nanoseconds: 0 })),
    fromDate: jest.fn((date: Date) => date),
  },
}));

jest.mock("firebase/functions", () => ({
  getFunctions: jest.fn(() => ({})),
  connectFunctionsEmulator: jest.fn(),
  httpsCallable: jest.fn(() => jest.fn()),
}));

jest.mock("firebase/storage", () => ({
  getStorage: jest.fn(() => ({})),
  ref: jest.fn(),
  uploadBytes: jest.fn(),
  getDownloadURL: jest.fn(),
}));

jest.mock("@/lib/firebase", () => ({
  app: {},
  auth: {},
  db: {},
  functions: {},
  storage: {},
}));

jest.mock("@react-native-firebase/app", () => ({
  getApp: jest.fn(() => ({ name: "[DEFAULT]" })),
}));

jest.mock("@react-native-firebase/analytics", () => ({
  getAnalytics: jest.fn(() => ({})),
  logEvent: jest.fn(() => Promise.resolve()),
  logScreenView: jest.fn(() => Promise.resolve()),
  setAnalyticsCollectionEnabled: jest.fn(() => Promise.resolve()),
}));

jest.mock("@react-native-firebase/crashlytics", () => ({
  getCrashlytics: jest.fn(() => ({})),
  recordError: jest.fn(),
}));

jest.mock("@react-native-firebase/messaging", () => ({
  AuthorizationStatus: {
    AUTHORIZED: 1,
    PROVISIONAL: 2,
  },
  getMessaging: jest.fn(() => ({})),
  getToken: jest.fn(),
  getInitialNotification: jest.fn(),
  isDeviceRegisteredForRemoteMessages: jest.fn(() => true),
  onMessage: jest.fn(() => jest.fn()),
  onNotificationOpenedApp: jest.fn(() => jest.fn()),
  onTokenRefresh: jest.fn(() => jest.fn()),
  registerDeviceForRemoteMessages: jest.fn(),
  requestPermission: jest.fn(),
}));

jest.mock("@/services/workout-service", () => ({
  createCompleteWorkout: jest.fn(),
}));

// ======================
// Component Mocks (Workout Flow)
// ======================

jest.mock("@/components/themed-text", () => {
  const React = require("react");
  const { Text } = require("react-native");
  return {
    ThemedText: ({ children, ...props }: any) => <Text {...props}>{children}</Text>,
  };
});

jest.mock("@/components/themed-view", () => {
  const React = require("react");
  const { View } = require("react-native");
  return {
    ThemedView: ({ children, ...props }: any) => <View {...props}>{children}</View>,
  };
});

jest.mock("@/components/ui/ThemedButton", () => {
  const React = require("react");
  const { Pressable, Text } = require("react-native");

  return ({ title, onPress, disabled, ...props }: any) => (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      onPress={disabled ? undefined : onPress}
      {...props}
    >
      <Text>{title}</Text>
    </Pressable>
  );
});

jest.mock("@/components/workout/AddExerciseSheet", () => {
  const React = require("react");
  const { View, Pressable, Text } = require("react-native");

  // Screens mount the sheet only while it is open.
  return ({ onAdd, onClose }: any) => (
    <View>
      <Pressable
        onPress={() =>
          onAdd([
            {
              id: "exercise-sheet-1",
              name: "Sheet Exercise",
              metricType: "weight_reps",
              sets: [{ id: "set-1", weight: 100, reps: 10 }],
            },
          ])
        }
      >
        <Text>SELECT_EXERCISE</Text>
      </Pressable>

      <Pressable onPress={onClose}>
        <Text>CLOSE_SHEET</Text>
      </Pressable>
    </View>
  );
});

jest.mock("@/components/workout/BuildExerciseItem", () => {
  const React = require("react");
  const { View, Text } = require("react-native");

  return ({ exercise }: any) => (
    <View>
      <Text>{exercise.name}</Text>
    </View>
  );
});

jest.mock("@/components/workout/CurrentWorkoutCard", () => {
  const React = require("react");
  const { View, Pressable, Text } = require("react-native");

  return ({ exercise, onExerciseComplete }: any) => (
    <View>
      <Text>{exercise.name}</Text>
      <Pressable onPress={() => onExerciseComplete(exercise)}>
        <Text>COMPLETE_CURRENT_EXERCISE</Text>
      </Pressable>
    </View>
  );
});

jest.mock("@/components/workout/NextExerciseItem", () => {
  const React = require("react");
  const { Pressable, Text } = require("react-native");

  return ({ exercise, onPress }: any) => (
    <Pressable onPress={onPress}>
      <Text>{exercise.name}</Text>
    </Pressable>
  );
});

jest.mock("@/components/workout/StopwatchDisplay", () => {
  const React = require("react");
  const { Text } = require("react-native");

  return {
    StopwatchDisplay: ({ hours, minutes, seconds }: any) => (
      <Text>{`${hours}:${minutes}:${seconds}`}</Text>
    ),
  };
});

// ======================
// Reanimated
// ======================

jest.mock("react-native-reanimated", () => {
  const React = require("react");
  const { View } = require("react-native");
  const AnimatedView = React.forwardRef((props: any, ref: any) => <View ref={ref} {...props} />);

  return {
    __esModule: true,
    createAnimatedComponent: (Component: any) => Component,
    default: {
      createAnimatedComponent: (Component: any) => Component,
      View: AnimatedView,
    },
    View: AnimatedView,
    Easing: { out: (easing: any) => easing, cubic: (value: number) => value },
    useAnimatedProps: (updater: () => object) => updater(),
    // Screens render in their finished state, so tests don't wait for animations.
    useReducedMotion: () => true,
    useAnimatedStyle: (updater?: () => object) => (typeof updater === "function" ? updater() : {}),
    useSharedValue: (value: any) => ({ value }),
    withRepeat: (value: any) => value,
    withSequence: (...args: any[]) => args[0],
    withTiming: (value: any) => value,
  };
});
