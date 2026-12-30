import StartupAnimation from "@/components/system/StartupAnimation";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Image } from "react-native";

let mockReduceMotion = false;
let mockFinishFade: () => void;

jest.mock("react-native-worklets", () => ({ scheduleOnRN: (callback: () => void) => callback() }));
jest.mock("react-native-reanimated", () => {
  const { View } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: { View },
    Easing: { inOut: (easing: unknown) => easing, sin: (value: number) => value },
    useAnimatedStyle: (updater: () => object) => updater(),
    useReducedMotion: () => mockReduceMotion,
    useSharedValue: (value: number) => ({ value }),
    withDelay: (_delay: number, animation: unknown) => animation,
    withTiming: (value: number, _config: object, onEnd?: () => void) => {
      if (onEnd) mockFinishFade = onEnd;
      return value;
    },
  };
});

// The animation is hidden from screen readers, so queries have to ask for hidden elements.
const hidden = { includeHiddenElements: true };

beforeEach(() => {
  mockReduceMotion = false;
  mockFinishFade = () => {
    throw new Error("The animation hasn't started");
  };
});

test("starts once the logo has loaded and finishes after it fades out", () => {
  const onFinish = jest.fn();
  render(<StartupAnimation onFinish={onFinish} />);
  expect(mockFinishFade).toThrow("The animation hasn't started");

  fireEvent(screen.getByTestId("startup-animation", hidden).findAllByType(Image)[0], "loadEnd");
  expect(onFinish).not.toHaveBeenCalled();

  mockFinishFade();
  expect(onFinish).toHaveBeenCalledTimes(1);
});

test("doesn't play when Reduce Motion is on", () => {
  mockReduceMotion = true;
  render(<StartupAnimation onFinish={jest.fn()} />);
  expect(screen.queryByTestId("startup-animation", hidden)).toBeNull();
});
