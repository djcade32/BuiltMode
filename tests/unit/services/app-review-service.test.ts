import { requestAppReview, hasReviewCooldownElapsed } from '@/services/app-review-service';
import { fetchUserStats } from '@/services/user-service';
import { useAppReviewStore } from '@/stores/app-review-store';
import { useUserStore } from '@/stores/user-store';
import { useWorkoutStore } from '@/stores/workout-store';
import { usePendingAppLinkStore } from '@/stores/pending-app-link-store';
import { getAuth } from 'firebase/auth';
import * as StoreReview from 'expo-store-review';
import { AppState, Platform } from 'react-native';

jest.mock('@/services/user-service', () => ({ fetchUserStats: jest.fn() }));
jest.mock('expo-store-review', () => ({ isAvailableAsync: jest.fn(), requestReview: jest.fn() }));
const stats = jest.mocked(fetchUserStats);
const available = jest.mocked(StoreReview.isAvailableAsync);
const ready = () => true;
beforeEach(() => {
  jest.clearAllMocks();
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
  Object.defineProperty(AppState, 'currentState', { configurable: true, value: 'active' });
  jest.mocked(getAuth).mockReturnValue({ currentUser: { uid: 'u1' } } as any);
  useUserStore.setState({ user: { uid: 'u1', isPracticeWeek: false } as any });
  useWorkoutStore.setState({ activeWorkoutDraft: null });
  usePendingAppLinkStore.setState({ pending: null });
  useAppReviewStore.setState({ pending: null, lastQueuedSessionByUid: {}, lastAppReviewRequestedAtByUid: {}, deviceRequestTimes: [] });
  useAppReviewStore.getState().queue('u1', 'w1');
  stats.mockResolvedValue({ totalWorkoutsLogged: 5, totalTargetsMet: 1 } as any);
  available.mockResolvedValue(true);
  jest.mocked(StoreReview.requestReview).mockResolvedValue(undefined);
});
test('requests once and records a request rather than a displayed rating', async () => {
  expect(await requestAppReview('u1', ready)).toBe(true);
  expect(StoreReview.requestReview).toHaveBeenCalledTimes(1);
  expect(useAppReviewStore.getState().lastAppReviewRequestedAtByUid.u1).toEqual(expect.any(Number));
  expect(await requestAppReview('u1', ready)).toBe(false);
});
test.each([{totalWorkoutsLogged:4,totalTargetsMet:1},{totalWorkoutsLogged:5,totalTargetsMet:0}])('requires both milestones: %j', async (value) => {
  stats.mockResolvedValue(value as any);
  expect(await requestAppReview('u1', ready)).toBe(false);
  expect(StoreReview.requestReview).not.toHaveBeenCalled();
});
test('blocks practice weeks and finishing workouts', async () => {
  useUserStore.setState({ user: {uid:'u1',isPracticeWeek:true} as any });
  expect(await requestAppReview('u1', ready)).toBe(false);
  useUserStore.setState({ user: {uid:'u1',isPracticeWeek:false} as any });
  useWorkoutStore.setState({ activeWorkoutDraft: {status:'finishing'} as any });
  expect(await requestAppReview('u1', ready)).toBe(false);
  expect(stats).not.toHaveBeenCalled();
});
test('rechecks account and screen after awaiting stats', async () => {
  stats.mockImplementationOnce(async () => {
    jest.mocked(getAuth).mockReturnValue({currentUser:{uid:'u2'}} as any);
    return {totalWorkoutsLogged:5,totalTargetsMet:1} as any;
  });
  expect(await requestAppReview('u1', ready)).toBe(false);
  expect(StoreReview.requestReview).not.toHaveBeenCalled();
});
test('cancels when navigation changes during availability check', async () => {
  let screenReady = true;
  available.mockImplementationOnce(async () => {screenReady = false; return true;});
  expect(await requestAppReview('u1', () => screenReady)).toBe(false);
  expect(StoreReview.requestReview).not.toHaveBeenCalled();
});
test('unavailable native review consumes opportunity without recording a request', async () => {
  available.mockResolvedValue(false);
  expect(await requestAppReview('u1', ready)).toBe(false);
  expect(useAppReviewStore.getState().pending).toBeNull();
  expect(useAppReviewStore.getState().deviceRequestTimes).toEqual([]);
});
test('concurrent attempts cannot both call native review', async () => {
  await Promise.all([requestAppReview('u1', ready), requestAppReview('u1', ready)]);
  expect(StoreReview.requestReview).toHaveBeenCalledTimes(1);
});
test('enforces account and device cooldowns and rolling annual cap', () => {
  const now = Date.now(), day = 86400000;
  useAppReviewStore.setState({lastAppReviewRequestedAtByUid:{u1:now-89*day}});
  expect(hasReviewCooldownElapsed('u1',now)).toBe(false);
  useAppReviewStore.setState({lastAppReviewRequestedAtByUid:{},deviceRequestTimes:[now-89*day]});
  expect(hasReviewCooldownElapsed('u2',now)).toBe(false);
  useAppReviewStore.setState({deviceRequestTimes:[now-91*day,now-182*day,now-273*day]});
  expect(hasReviewCooldownElapsed('u1',now)).toBe(false);
  useAppReviewStore.setState({deviceRequestTimes:[now-366*day]});
  expect(hasReviewCooldownElapsed('u1',now)).toBe(true);
});
test('failures never escape to workout completion', async () => {
  const warning = jest.spyOn(console,'warn').mockImplementation(() => {});
  jest.mocked(StoreReview.requestReview).mockRejectedValueOnce(new Error('native failure'));
  expect(await requestAppReview('u1',ready)).toBe(false);
  expect(useAppReviewStore.getState().deviceRequestTimes).toHaveLength(1);
  warning.mockRestore();
});
test('old work cannot clear a newer workout opportunity', () => {
  useAppReviewStore.getState().queue('u1','w2');
  useAppReviewStore.getState().clear({uid:'u1',sessionId:'w1'});
  expect(useAppReviewStore.getState().pending?.sessionId).toBe('w2');
});
