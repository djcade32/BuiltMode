import React from 'react';
import { act, render } from '@testing-library/react-native';
import { AppState } from 'react-native';
import AppReviewPrompt from '@/components/system/AppReviewPrompt';
import { requestAppReview } from '@/services/app-review-service';
import { useAppReviewStore } from '@/stores/app-review-store';
import { useUserStore } from '@/stores/user-store';
import { useWorkoutStore } from '@/stores/workout-store';
import { usePendingAppLinkStore } from '@/stores/pending-app-link-store';
let mockPath = '/feed';
jest.mock('expo-router', () => ({usePathname: () => mockPath}));
jest.mock('@/services/app-review-service', () => ({requestAppReview: jest.fn().mockResolvedValue(true)}));
beforeEach(() => {
  jest.useFakeTimers(); jest.clearAllMocks(); mockPath = '/feed';
  jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove: jest.fn() });
  Object.defineProperty(AppState,'currentState',{configurable:true,value:'active'});
  useUserStore.setState({user:{uid:'u1',isPracticeWeek:false} as any});
  useWorkoutStore.setState({activeWorkoutDraft:null});
  usePendingAppLinkStore.setState({pending:null});
  useAppReviewStore.setState({pending:{uid:'u1',sessionId:'w1'}});
});
afterEach(() => jest.useRealTimers());
test('waits for feed to settle before requesting', () => {
  render(<AppReviewPrompt uid="u1" />);
  act(() => jest.advanceTimersByTime(2999));
  expect(requestAppReview).not.toHaveBeenCalled();
  act(() => jest.advanceTimersByTime(1));
  expect(requestAppReview).toHaveBeenCalledWith('u1',expect.any(Function));
});
test('does not interrupt the completion screen or active workout', () => {
  mockPath='/workoutComplete';
  const view=render(<AppReviewPrompt uid="u1" />);
  act(() => jest.advanceTimersByTime(4000));
  expect(requestAppReview).not.toHaveBeenCalled();
  mockPath='/feed';
  act(() => useWorkoutStore.setState({activeWorkoutDraft:{status:'finishing'} as any}));
  view.rerender(<AppReviewPrompt uid="u1" />);
  act(() => jest.advanceTimersByTime(4000));
  expect(requestAppReview).not.toHaveBeenCalled();
});
test('invalidates an in-flight request when leaving the safe screen', () => {
  const view=render(<AppReviewPrompt uid="u1" />);
  act(() => jest.advanceTimersByTime(3000));
  const isReady=jest.mocked(requestAppReview).mock.calls[0][1];
  expect(isReady()).toBe(true);
  mockPath='/settings'; view.rerender(<AppReviewPrompt uid="u1" />);
  expect(isReady()).toBe(false);
});
test('discards opportunities belonging to another account', () => {
  render(<AppReviewPrompt uid="u2" />);
  act(() => jest.advanceTimersByTime(4000));
  expect(requestAppReview).not.toHaveBeenCalled();
  expect(useAppReviewStore.getState().pending).toBeNull();
});
test('backgrounding cancels the timer and foregrounding starts a fresh delay', () => {
  let onChange: (state: string) => void = () => {};
  const remove = jest.fn();
  const listener = jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, callback) => {
    onChange = callback as (state: string) => void;
    return { remove };
  });
  const view = render(<AppReviewPrompt uid="u1" />);
  act(() => jest.advanceTimersByTime(2000));
  act(() => onChange('background'));
  act(() => jest.advanceTimersByTime(4000));
  expect(requestAppReview).not.toHaveBeenCalled();
  act(() => onChange('active'));
  act(() => jest.advanceTimersByTime(3000));
  expect(requestAppReview).toHaveBeenCalledTimes(1);
  view.unmount();
  expect(remove).toHaveBeenCalledTimes(1);
  listener.mockRestore();
});
test('prioritizes invitation navigation over requesting a review', () => {
  usePendingAppLinkStore.setState({ pending: { receivedAt: 1 } as any });
  render(<AppReviewPrompt uid="u1" />);
  act(() => jest.advanceTimersByTime(4000));
  expect(requestAppReview).not.toHaveBeenCalled();
});
