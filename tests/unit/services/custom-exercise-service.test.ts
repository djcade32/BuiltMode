import { MUSCLE_GROUPS } from '@/constants/exercises';
import { saveCustomExerciseRequestSchema } from '@/packages/shared/src/schemas/custom-exercise';
import { deleteCustomExercise, getCustomExercises, saveCustomExercise } from '@/services/custom-exercise-service';
import { collection, getDocs } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';

jest.mock('@/lib/firebase', () => ({ db: {}, functions: {} }));
jest.mock('firebase/firestore', () => ({ collection: jest.fn(), getDocs: jest.fn() }));
jest.mock('firebase/functions', () => ({ httpsCallable: jest.fn() }));
const definition = { name: 'Custom Carry', type: 'conditioning' as const, metricType: 'distance' as const };
beforeEach(() => jest.clearAllMocks());
test('reads only the requested user library and ignores malformed entries', async () => {
  jest.mocked(getDocs).mockResolvedValue({ docs: [
    { id: 'saved', data: () => ({ ...definition, id: 'untrusted-id', createdAt: 1 }) },
    { id: 'invalid', data: () => ({ name: 'Incomplete' }) },
  ] } as any);
  expect(await getCustomExercises('owner')).toEqual([{ ...definition, id: 'saved' }]);
  expect(collection).toHaveBeenCalledWith({}, 'users', 'owner', 'customExercises');
});
test('sends only validated definition data, without an owner supplied by the client', async () => {
  const save = jest.fn().mockResolvedValue({ data: { ...definition, id: 'saved' } });
  jest.mocked(httpsCallable).mockReturnValue(save as any);
  expect(await saveCustomExercise({ ...definition, name: ' Custom   Carry ' })).toEqual({ ...definition, id: 'saved' });
  expect(save).toHaveBeenCalledWith(definition);
  expect(httpsCallable).toHaveBeenCalledWith({}, 'saveCustomExercise');
});
test('sends picked muscles, and rejects unknown, repeated or too many', async () => {
  const save = jest.fn().mockResolvedValue({ data: { ...definition, mainMuscles: ['core'], id: 'saved' } });
  jest.mocked(httpsCallable).mockReturnValue(save as any);
  expect((await saveCustomExercise({ ...definition, mainMuscles: ['core'] })).mainMuscles).toEqual(['core']);
  expect(save).toHaveBeenCalledWith({ ...definition, mainMuscles: ['core'] });
  for (const mainMuscles of [['neck'], ['core', 'core'], ['core', 'back', 'chest', 'quads']]) {
    await expect(saveCustomExercise({ ...definition, mainMuscles } as any)).rejects.toThrow();
  }
  expect(save).toHaveBeenCalledTimes(1);
});
test('accepts every muscle in the catalog', () => {
  for (const muscle of MUSCLE_GROUPS) {
    expect(saveCustomExerciseRequestSchema.safeParse({ ...definition, mainMuscles: [muscle] }).success).toBe(true);
  }
});
test('rejects missing names and unexpected fields before calling the server', async () => {
  await expect(saveCustomExercise({ ...definition, name: ' ' })).rejects.toThrow();
  await expect(saveCustomExercise({ ...definition, uid: 'another-user' } as any)).rejects.toThrow();
  expect(httpsCallable).not.toHaveBeenCalled();
});
test('surfaces failed reads and writes rather than pretending they succeeded', async () => {
  jest.mocked(getDocs).mockRejectedValue(new Error('Offline'));
  await expect(getCustomExercises('owner')).rejects.toThrow('Offline');
  jest.mocked(httpsCallable).mockReturnValue(jest.fn().mockRejectedValue(new Error('Save failed')) as any);
  await expect(saveCustomExercise(definition)).rejects.toThrow('Save failed');
  await expect(getCustomExercises('')).rejects.toThrow('Sign in');
});


test('deletion sends only a validated ID to the authenticated callable', async () => {
  const remove = jest.fn().mockResolvedValue({ data: { success: true } });
  jest.mocked(httpsCallable).mockReturnValue(remove as any);
  await deleteCustomExercise('a'.repeat(64));
  expect(httpsCallable).toHaveBeenCalledWith({}, 'deleteCustomExercise');
  expect(remove).toHaveBeenCalledWith({ id: 'a'.repeat(64) });
});
test('deletion rejects invalid IDs before contacting the server', async () => {
  await expect(deleteCustomExercise('../other')).rejects.toThrow();
  await expect(deleteCustomExercise('')).rejects.toThrow();
  expect(httpsCallable).not.toHaveBeenCalled();
});
test('deletion surfaces failed responses and network failures', async () => {
  jest.mocked(httpsCallable).mockReturnValue(jest.fn().mockResolvedValue({ data: { success: false } }) as any);
  await expect(deleteCustomExercise('a'.repeat(64))).rejects.toThrow('Unable to delete');
  jest.mocked(httpsCallable).mockReturnValue(jest.fn().mockRejectedValue(new Error('Offline')) as any);
  await expect(deleteCustomExercise('a'.repeat(64))).rejects.toThrow('Offline');
});
