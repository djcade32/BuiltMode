import AppUpdateGate from '@/components/system/AppUpdateGate';
import { fetchVersionPolicy } from '@/services/app-version-service';
import { useAppVersionStore } from '@/stores/app-version-store';
import { useWorkoutStore } from '@/stores/workout-store';
import { useAuthStore } from '@/stores/auth-store';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AppState, AppStateStatus, Linking, Modal } from 'react-native';

jest.mock('expo-application', () => ({ nativeApplicationVersion: '1.0.0' }));
jest.mock('@/services/app-version-service', () => ({ fetchVersionPolicy: jest.fn() }));
jest.mock('@/stores/auth-store', () => {
  const { create } = require('zustand');
  return { useAuthStore: create(() => ({ user: { uid: 'u1' } })) };
});
jest.mock('@/stores/workout-store', () => {
  const { create } = require('zustand');
  return { useWorkoutStore: create(() => ({ activeWorkoutDraft: null })) };
});
const optional = { latestVersion: '1.1.0', minimumSupportedVersion: '1.0.0', storeUrl: 'https://apps.apple.com/us/app/builtmode/id6785689135' };
const required = { ...optional, minimumSupportedVersion: '1.1.0' };
let client: QueryClient;
let onAppState: (state: AppStateStatus) => void;
const mount = () => render(<QueryClientProvider client={client}><AppUpdateGate /></QueryClientProvider>);
beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  Object.defineProperty(AppState, 'currentState', { configurable: true, value: 'active' });
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => {
    onAppState = listener;
    return { remove: jest.fn() };
  });
  jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  useAppVersionStore.setState({ policies: {}, dismissals: {}, promptVisible: false });
  useWorkoutStore.setState({ activeWorkoutDraft: null });
  useAuthStore.setState({ user: { uid: 'u1' } as any });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  jest.mocked(fetchVersionPolicy).mockResolvedValue(optional);
});
afterEach(() => { cleanup(); client.clear(); jest.restoreAllMocks(); });

test('optional dismissal survives remount, but a newer release can prompt', async () => {
  const view = mount();
  await screen.findByText('Update Available');
  fireEvent.press(screen.getByText('Maybe Later'));
  expect(screen.queryByText('Update Available')).toBeNull();
  view.unmount();
  mount();
  await waitFor(() => expect(fetchVersionPolicy).toHaveBeenCalledTimes(2));
  expect(screen.queryByText('Update Available')).toBeNull();
  act(() => useAppVersionStore.getState().setPolicy('ios', { ...optional, latestVersion: '1.2.0' }));
  expect(screen.getByText('Update Available')).toBeTruthy();
});
test('required update cannot be dismissed with Android back and opens store', async () => {
  jest.mocked(fetchVersionPolicy).mockResolvedValue(required);
  const view = mount();
  await screen.findByText('Update Required');
  expect(screen.queryByText('Maybe Later')).toBeNull();
  fireEvent(view.UNSAFE_getByType(Modal), 'requestClose');
  expect(screen.getByText('Update Required')).toBeTruthy();
  fireEvent.press(screen.getByText('Update Now'));
  await waitFor(() => expect(Linking.openURL).toHaveBeenCalledWith(required.storeUrl));
});
test('offline preserves a cached required policy; a successful removal clears it', async () => {
  useAppVersionStore.getState().setPolicy('ios', required);
  jest.mocked(fetchVersionPolicy).mockRejectedValue(new Error('offline'));
  mount();
  await waitFor(() => expect(client.getQueryState(['app-version-policy', 'ios'])?.status).toBe('error'));
  expect(screen.getByText('Update Required')).toBeTruthy();
  jest.mocked(fetchVersionPolicy).mockResolvedValue(null);
  fireEvent.press(screen.getByText('Check Again'));
  await waitFor(() => expect(screen.queryByText('Update Required')).not.toBeOnTheScreen());
});
test('no cached policy and failed read leave the app usable', async () => {
  jest.mocked(fetchVersionPolicy).mockRejectedValue(new Error('permission denied'));
  mount();
  await waitFor(() => expect(client.getQueryState(['app-version-policy', 'ios'])?.status).toBe('error'));
  expect(screen.queryByText('Update Required')).toBeNull();
  expect(useAppVersionStore.getState().promptVisible).toBe(false);
});
test.each(['active', 'finishing'])('defers required prompt during an existing %s workout', async (status) => {
  useWorkoutStore.setState({ activeWorkoutDraft: { uid: 'u1', sessionId: 'existing', status } as any });
  jest.mocked(fetchVersionPolicy).mockResolvedValue(required);
  mount();
  await waitFor(() => expect(useAppVersionStore.getState().policies.ios).toEqual(required));
  expect(screen.queryByText('Update Required')).toBeNull();
  act(() => useWorkoutStore.setState({ activeWorkoutDraft: null }));
  expect(screen.getByText('Update Required')).toBeTruthy();
});
test('another account’s draft does not bypass restriction', async () => {
  useWorkoutStore.setState({ activeWorkoutDraft: { uid: 'someone-else', status: 'active' } as any });
  jest.mocked(fetchVersionPolicy).mockResolvedValue(required);
  mount();
  await screen.findByText('Update Required');
});
test('foreground refresh is throttled to an hour for optional policies', async () => {
  mount();
  await screen.findByText('Update Available');
  act(() => { onAppState('background'); onAppState('active'); });
  expect(fetchVersionPolicy).toHaveBeenCalledTimes(1);
  act(() => client.setQueryData(['app-version-policy', 'ios'], optional, { updatedAt: Date.now() - 3600001 }));
  act(() => { onAppState('background'); onAppState('active'); });
  await waitFor(() => expect(fetchVersionPolicy).toHaveBeenCalledTimes(2));
});
test('store failure is visible without dismissing the restriction', async () => {
  jest.mocked(fetchVersionPolicy).mockResolvedValue(required);
  jest.mocked(Linking.openURL).mockRejectedValue(new Error('unavailable'));
  mount();
  await screen.findByText('Update Required');
  fireEvent.press(screen.getByText('Update Now'));
  await screen.findByText('Unable to open the store. Please try again.');
  expect(screen.getByText('Update Required')).toBeTruthy();
});

test('required policy overrides a dismissal of the same release', async () => {
  useAppVersionStore.getState().dismiss('ios', required.latestVersion);
  jest.mocked(fetchVersionPolicy).mockResolvedValue(required);
  mount();
  await screen.findByText('Update Required');
});
test('required policy is refreshed on returning from the store, even within an hour', async () => {
  jest.mocked(fetchVersionPolicy).mockResolvedValue(required);
  mount();
  await screen.findByText('Update Required');
  act(() => onAppState('background'));
  expect(screen.queryByText('Update Required')).toBeNull();
  jest.mocked(fetchVersionPolicy).mockResolvedValue(null);
  act(() => onAppState('active'));
  await waitFor(() => expect(fetchVersionPolicy).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.queryByText('Update Required')).not.toBeOnTheScreen());
});
test('a cached policy that the installed app satisfies does not prompt', async () => {
  useAppVersionStore.getState().setPolicy('ios', { ...optional, latestVersion: '1.0.0', minimumSupportedVersion: '0.9.0' });
  jest.mocked(fetchVersionPolicy).mockRejectedValue(new Error('offline'));
  mount();
  await waitFor(() => expect(client.getQueryState(['app-version-policy', 'ios'])?.status).toBe('error'));
  expect(screen.queryByText('Update Available')).toBeNull();
  expect(screen.queryByText('Update Required')).toBeNull();
});
