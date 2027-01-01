import { Redirect } from "expo-router";

/**
 * Catches links to screens that don't exist, in place of Expo Router's developer page.
 * Home then reopens the active workout, if there is one.
 */
export default function NotFound() {
  return <Redirect href="/" />;
}
