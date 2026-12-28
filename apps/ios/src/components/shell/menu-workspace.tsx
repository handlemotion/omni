import { workspaceLabel, type Workspace } from "@omni/client";
import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import {
  IconConnections,
  IconLogOut,
  IconPlus,
  IconSettings,
  IconUpgrade,
  IconUserAdd,
  IconUserRound,
} from "@/components/icons.ts";
import { Avatar } from "@/components/ui/avatar.tsx";
import { BottomSheet, useSheet } from "@/components/ui/bottom-sheet.tsx";
import { PressableScale } from "@/components/ui/pressable-scale.tsx";
import { Text } from "@/components/ui/text.tsx";
import { usePictureSource } from "@/lib/picture.ts";
import { signOut, useSession } from "@/lib/session.ts";
import { openOnWeb, useWorkspaceMenu } from "@/lib/workspace-menu.ts";
import { openWorkspace, useWorkspace } from "@/lib/workspace.ts";
import { colors, iconSize, radius, space } from "@/theme/tokens.ts";
import { AccountChoices, ChoiceRow } from "./mailbox-chooser.tsx";
import { useMenuPlace } from "./menu-nav.ts";
import { MenuRow, SheetDivider } from "./menu-row.tsx";

const SHEET_LEAD = space(9);

/**
 * The workspace at the foot of the root's menu. A tap opens its drawer: switch workspace, pick an
 * account, settings, connections, log out. `onLeave` runs as one of them is picked.
 */
export function WorkspaceButton({ onLeave }: { onLeave: () => void }) {
  const { active, all } = useWorkspace();
  const name = useSession().data?.user.name;
  const sheet = useSheet();
  const place = useMenuPlace();
  const logo = usePictureSource(active?.logo);
  const menu = useWorkspaceMenu(active);
  if (!active) return null;
  const label = workspaceLabel(active, name);
  const pick = (then: () => void) =>
    sheet.pick(() => {
      onLeave();
      then();
    });
  const switchTo = (id: string) => {
    openWorkspace(id);
    if (place.mailbox) place.openMail({ mailbox: null });
  };
  const settings = (page: "general" | "accounts" | "people" | "billing") =>
    pick(() => openOnWeb({ settings: page, workspace: active }));
  return (
    <>
      <PressableScale
        accessibilityLabel={`Workspace, ${label}`}
        onPress={sheet.open}
        containerStyle={styles.place}
        style={styles.workspace}
      >
        <Avatar name={label} size={SHEET_LEAD} photo={logo} shape="workspace" />
        <Text size="heading" weight="medium" numberOfLines={1} style={styles.name}>
          {label}
        </Text>
      </PressableScale>
      <BottomSheet
        isOpen={sheet.isOpen}
        onClose={sheet.close}
        onClosed={sheet.onClosed}
        title="Workspaces"
      >
        {all.map((workspace) => (
          <WorkspaceChoice
            key={workspace.id}
            workspace={workspace}
            name={workspaceLabel(workspace, name)}
            chosen={workspace.id === active.id}
            onPress={() => pick(() => workspace.id === active.id || switchTo(workspace.id))}
          />
        ))}
        {menu.canCreate ? (
          <MenuRow
            lead={
              <View style={styles.newLead}>
                <IconPlus size={iconSize.field} color={colors.mutedForeground} />
              </View>
            }
            leadWidth={SHEET_LEAD}
            label="New workspace"
            onPress={() => pick(() => openOnWeb("onboarding"))}
          />
        ) : null}
        <AccountChoices pick={pick} />
        <SheetDivider />
        <MenuRow
          leadWidth={SHEET_LEAD}
          icon={IconUserRound}
          muted
          label="Account settings"
          onPress={() => pick(() => router.push("/settings"))}
        />
        <MenuRow
          leadWidth={SHEET_LEAD}
          icon={IconSettings}
          muted
          label="Workspace settings"
          onPress={() => settings("general")}
        />
        <MenuRow
          leadWidth={SHEET_LEAD}
          icon={IconConnections}
          muted
          label="Connections"
          onPress={() => settings("accounts")}
        />
        {menu.team || menu.upgrade ? <SheetDivider /> : null}
        {menu.team ? (
          <MenuRow
            leadWidth={SHEET_LEAD}
            icon={IconUserAdd}
            muted
            label="Invite members"
            onPress={() => settings("people")}
          />
        ) : null}
        {menu.upgrade ? (
          <MenuRow
            icon={IconUpgrade}
            leadWidth={SHEET_LEAD}
            accent
            label="Upgrade"
            onPress={() => settings("billing")}
          />
        ) : null}
        <SheetDivider />
        <MenuRow
          leadWidth={SHEET_LEAD}
          icon={IconLogOut}
          muted
          label="Log out"
          onPress={() => pick(() => void signOut())}
        />
      </BottomSheet>
    </>
  );
}

function WorkspaceChoice(props: {
  workspace: Workspace;
  name: string;
  chosen: boolean;
  onPress: () => void;
}) {
  const logo = usePictureSource(props.workspace.logo);
  return (
    <ChoiceRow
      lead={<Avatar name={props.name} size={SHEET_LEAD} photo={logo} shape="workspace" />}
      name={props.name}
      chosen={props.chosen}
      onPress={props.onPress}
      style={styles.choice}
    />
  );
}

const styles = StyleSheet.create({
  place: { alignSelf: "flex-start", maxWidth: "100%" },
  workspace: { flexDirection: "row", alignItems: "center", gap: space(3), height: space(12) },
  name: { flexShrink: 1 },
  choice: { minHeight: space(15), paddingVertical: 0 },
  newLead: {
    width: SHEET_LEAD,
    height: SHEET_LEAD,
    borderRadius: radius.full,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.hairlineLine,
    alignItems: "center",
    justifyContent: "center",
  },
});
