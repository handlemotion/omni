import { formatBytes, type DriveNode } from "@omni/client";
import { daysAgo } from "@omni/mail-core/list-dates";
import { StyleSheet, View } from "react-native";
import { PressableRow } from "@/components/ui/pressable-row.tsx";
import { Text } from "@/components/ui/text.tsx";
import { listTime } from "@/lib/mail.ts";
import { colors, space } from "@/theme/tokens.ts";
import { FileTile } from "./file-glyph.tsx";

function fileDay(iso: string) {
  const ago = daysAgo(new Date(iso), new Date());
  if (ago <= 0) return "Today";
  return ago === 1 ? "Yesterday" : listTime(iso);
}

/**
 * A file or folder as a row, after the desktop's list: its tile, its name, and when it changed
 * and how big it is ("Today · 212 KB").
 */
export function NodeRow({ node, onPress }: { node: DriveNode; onPress: () => void }) {
  const folder = node.kind === "folder";
  const meta = [fileDay(node.updatedAt), folder ? null : formatBytes(node.size)]
    .filter(Boolean)
    .join(" · ");
  return (
    <PressableRow style={styles.row} onPress={onPress}>
      <FileTile node={node} />
      <View style={styles.text}>
        <Text size="body" numberOfLines={1} ellipsizeMode={folder ? "tail" : "middle"}>
          {node.name}
        </Text>
        <Text size="caption" tone="mutedForeground" tabular numberOfLines={1}>
          {meta}
        </Text>
      </View>
    </PressableRow>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: "center", gap: space(3), paddingVertical: 0 },
  text: {
    flex: 1,
    minWidth: 0,
    gap: space(0.5),
    paddingVertical: space(4),
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
});
