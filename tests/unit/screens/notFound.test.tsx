import NotFound from "@/app/+not-found";
import { render, screen } from "@testing-library/react-native";

jest.mock("expo-router", () => {
  const { Text } = require("react-native");
  return { Redirect: ({ href }: { href: string }) => <Text>{`Redirect:${href}`}</Text> };
});

test("an unknown link goes to Home instead of a developer page", () => {
  render(<NotFound />);
  expect(screen.getByText("Redirect:/")).toBeTruthy();
});
