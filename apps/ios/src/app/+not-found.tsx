import { Redirect } from "expo-router";

/** A link to a page the app no longer has (Drive, Calendar, Meetings) opens the Inbox. */
export default function NotFound() {
  return <Redirect href="/mail" />;
}
