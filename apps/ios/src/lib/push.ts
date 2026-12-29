import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import { useEffect } from "react";
import { Platform } from "react-native";
import { api, call, inWorkspace } from "./api.ts";
import * as SecureStore from "./secure-store";
import { openWorkspace } from "./workspace.ts";
import { currentWorkspaceId } from "./workspace-id.ts";

const TOKEN_KEY = "omni_push_token";
let handledResponseId: string | null = null;
let lastRegistered: string | null = null;
let inFlightRegistration: string | null = null;

if (Platform.OS !== "web") {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

function easProjectId() {
  const fromExtra = (Constants.expoConfig?.extra as { eas?: { projectId?: unknown } } | undefined)
    ?.eas?.projectId;
  if (typeof fromExtra === "string" && fromExtra.length > 0) return fromExtra;
  const fromEas = Constants.easConfig?.projectId;
  return typeof fromEas === "string" && fromEas.length > 0 ? fromEas : undefined;
}

function deviceLabel() {
  const os = Device.osName && Device.osVersion ? `${Device.osName} ${Device.osVersion}` : null;
  const label = [Device.modelName, os].filter(Boolean).join(" · ").trim();
  return label ? label.slice(0, 200) : null;
}

async function ensurePermission() {
  const existing = await Notifications.getPermissionsAsync();
  if (existing.granted) return true;
  if (!existing.canAskAgain) return false;
  const requested = await Notifications.requestPermissionsAsync();
  return requested.granted;
}

async function registerToken(
  workspaceId: string,
  projectId: string,
  devicePushToken?: Notifications.DevicePushToken,
) {
  if (!(await ensurePermission())) return;
  const { data: expoToken } = await Notifications.getExpoPushTokenAsync({
    projectId,
    ...(devicePushToken ? { devicePushToken } : {}),
  });
  if (!expoToken) return;
  const registration = `${workspaceId}:${expoToken}`;
  if (lastRegistered === registration || inFlightRegistration === registration) return;
  inFlightRegistration = registration;
  try {
    await call(
      api["push-tokens"].$post(
        { json: { expoToken, device: deviceLabel() } },
        inWorkspace(workspaceId),
      ),
    );
    lastRegistered = registration;
    SecureStore.setItem(TOKEN_KEY, expoToken);
  } finally {
    if (inFlightRegistration === registration) inFlightRegistration = null;
  }
}

/** Removes the device's registered push token on sign-out. Never throws. */
export async function unregisterPushToken() {
  lastRegistered = null;
  inFlightRegistration = null;
  const token = SecureStore.getItem(TOKEN_KEY);
  if (!token) return;
  await SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => {});
  await call(
    api["push-tokens"][":token"].$delete({ param: { token } }, inWorkspace(currentWorkspaceId())),
  ).catch(() => {});
}

function openFromResponse(response: Notifications.NotificationResponse | null) {
  if (!response) return;
  const id = response.notification.request.identifier;
  if (id === handledResponseId) return;
  handledResponseId = id;
  const data = response.notification.request.content.data as
    | { orgId?: unknown; threadId?: unknown }
    | undefined;
  if (typeof data?.orgId === "string" && data.orgId !== currentWorkspaceId()) {
    openWorkspace(data.orgId);
  }
  if (typeof data?.threadId === "string") {
    router.push({ pathname: "/mail/thread/[id]", params: { id: data.threadId } });
    return;
  }
  router.navigate("/mail");
}

/**
 * Registers the phone for Expo push notifications when signed in (skipped on web, Simulator, or
 * self-hosted builds with no EAS project ID), keeps the token bound to the active workspace, and
 * routes notification taps to the target workspace and thread.
 */
export function usePushNotifications(orgId: string | undefined, userId: string | undefined) {
  useEffect(() => {
    if (!orgId || !userId || Platform.OS === "web" || !Device.isDevice) return;
    const projectId = easProjectId();
    if (!projectId) return;
    let active = true;
    const sync = (devicePushToken?: Notifications.DevicePushToken) => {
      if (!active) return;
      void registerToken(orgId, projectId, devicePushToken).catch((error: unknown) => {
        console.warn("push: registration failed", error);
      });
    };
    sync();
    // WARNING: always pass the listener's device token, or `getExpoPushTokenAsync` re-triggers this listener in a loop.
    const tokenSub = Notifications.addPushTokenListener((devicePushToken) => sync(devicePushToken));
    return () => {
      active = false;
      tokenSub.remove();
    };
  }, [orgId, userId]);

  useEffect(() => {
    if (!orgId || !userId || Platform.OS === "web") return;
    openFromResponse(Notifications.getLastNotificationResponse());
    const responseSub = Notifications.addNotificationResponseReceivedListener(openFromResponse);
    return () => responseSub.remove();
  }, [orgId, userId]);
}
