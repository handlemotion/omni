import { Directory, File, Paths } from "expo-file-system";
import { Platform } from "react-native";

/**
 * Deletes what the app kept on the phone when it had Drive (copies, offline files, unsent uploads
 * and listings): on sign out and when another account signs in, so the next person never finds
 * the last one's files.
 */
export function forgetDriveFiles() {
  if (Platform.OS === "web") return;
  const kept = [
    ...["drive-files", "drive", "drive-preview", "drive-uploads", "drive-links"].map(
      (name) => new Directory(Paths.cache, name),
    ),
    new Directory(Paths.document, "drive-offline"),
    new File(Paths.document, "drive-uploads.json"),
    new File(Paths.document, "drive-listings.json"),
  ];
  for (const one of kept) if (one.exists) one.delete();
}
