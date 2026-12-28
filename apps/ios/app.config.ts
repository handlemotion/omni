import type { ExpoConfig } from "expo/config";
import { type ConfigPlugin, withXcodeProject } from "expo/config-plugins";
import pkg from "./package.json";

const scheme = process.env.OMNI_IOS_SCHEME || "omni";
const linkHost = process.env.OMNI_IOS_LINK_HOST;
const easProjectId = process.env.OMNI_IOS_EAS_PROJECT_ID;
const updateChannel = process.env.OMNI_IOS_UPDATE_CHANNEL || "production";
const apsMode = updateChannel === "production" ? "production" : "development";

const MICROPHONE_USE = "Wok listens while you dictate a search.";

const config: ExpoConfig = {
  name: process.env.OMNI_IOS_NAME || "Wok",
  slug: process.env.OMNI_IOS_SLUG || "omni",
  version: process.env.OMNI_IOS_VERSION || pkg.version,
  icon: "./assets/icon.png",
  orientation: "portrait",
  scheme,
  userInterfaceStyle: "light",
  ...(easProjectId
    ? {
        runtimeVersion: { policy: "fingerprint" },
        updates: {
          url: `https://u.expo.dev/${easProjectId}`,
          requestHeaders: { "expo-channel-name": updateChannel },
        },
        extra: { eas: { projectId: easProjectId } },
      }
    : { updates: { enabled: false } }),
  ios: {
    bundleIdentifier: process.env.OMNI_IOS_BUNDLE_ID || "app.omni.ios",
    buildNumber: process.env.OMNI_IOS_BUILD_NUMBER || "1",
    ...(process.env.OMNI_IOS_TEAM_ID ? { appleTeamId: process.env.OMNI_IOS_TEAM_ID } : {}),
    ...(linkHost ? { associatedDomains: [`applinks:${linkHost}`] } : {}),
    supportsTablet: false,
    config: { usesNonExemptEncryption: false },
  },
  plugins: [
    "expo-router",
    "expo-secure-store",
    ...(easProjectId
      ? [["expo-notifications", { mode: apsMode }] as [string, { mode: string }]]
      : []),
    [
      "expo-splash-screen",
      { backgroundColor: "#0e6fff", image: "./assets/splash-icon.png", imageWidth: 200 },
    ],
    ["expo-image-picker", { cameraPermission: false, microphonePermission: MICROPHONE_USE }],
    [
      "expo-speech-recognition",
      {
        microphonePermission: MICROPHONE_USE,
        speechRecognitionPermission: "Wok turns what you dictate into search text.",
      },
    ],
    [
      "@sentry/react-native/expo",
      {
        url: process.env.SENTRY_URL || "https://sentry.io/",
        organization: process.env.SENTRY_ORG,
        project: process.env.SENTRY_IOS_PROJECT,
        disableAutoUpload: !process.env.SENTRY_AUTH_TOKEN,
      },
    ],
  ],
  experiments: { typedRoutes: true, reactCompiler: true },
};

const withManualAppTargetSigning: ConfigPlugin<{ team: string; profile: string }> = (base, opts) =>
  withXcodeProject(base, (mod) => {
    const project = mod.modResults;
    const { firstTarget } = project.getFirstTarget();
    const lists = project.pbxXCConfigurationList();
    const configs = project.pbxXCBuildConfigurationSection();
    for (const { value } of lists[firstTarget.buildConfigurationList].buildConfigurations) {
      Object.assign(configs[value].buildSettings, {
        CODE_SIGN_STYLE: "Manual",
        CODE_SIGN_IDENTITY: '"Apple Distribution"',
        DEVELOPMENT_TEAM: opts.team,
        PROVISIONING_PROFILE_SPECIFIER: `"${opts.profile}"`,
      });
    }
    return mod;
  });

const profile = process.env.OMNI_IOS_PROFILE;
const team = process.env.OMNI_IOS_TEAM_ID;
export default profile && team ? withManualAppTargetSigning(config, { team, profile }) : config;
