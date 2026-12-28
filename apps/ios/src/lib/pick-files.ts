import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";

/** A file picked on the phone: where its bytes are, and what the Worker is told about it. */
export interface PickedFile {
  uri: string;
  name: string;
  size: number;
  mimeType: string | null;
}

const sizeOf = (uri: string, size: number | null | undefined) => size ?? new File(uri).size;

/** Files from the Files app (iCloud Drive, On My iPhone, other providers), several at once. */
export async function pickDocuments() {
  const result = await DocumentPicker.getDocumentAsync({
    multiple: true,
    copyToCacheDirectory: true,
  });
  if (result.canceled) return [] satisfies PickedFile[];
  return result.assets.map((asset) => ({
    uri: asset.uri,
    name: asset.name,
    size: sizeOf(asset.uri, asset.size),
    mimeType: asset.mimeType ?? null,
  }));
}

/**
 * Photos and videos from the library, through the system picker (no permission prompt), converted
 * to formats every mail client opens.
 */
export async function pickMedia() {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images", "videos"],
    allowsMultipleSelection: true,
    quality: 1,
  });
  if (result.canceled) return [] satisfies PickedFile[];
  return result.assets.map((asset) => ({
    uri: asset.uri,
    name: asset.fileName ?? asset.uri.split("/").pop() ?? "Photo",
    size: sizeOf(asset.uri, asset.fileSize),
    mimeType: asset.mimeType ?? null,
  }));
}
