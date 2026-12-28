import { mailboxName } from "@omni/client";
import type { ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { IconCircleCheck } from "@/components/icons.ts";
import { MailboxAvatar } from "@/components/inbox/mailbox-avatar.tsx";
import { MailboxCluster, type ClusterFace } from "@/components/inbox/mailbox-cluster.tsx";
import { PressableRow } from "@/components/ui/pressable-row.tsx";
import { Text } from "@/components/ui/text.tsx";
import { useMailboxes } from "@/lib/mail.ts";
import { useSession } from "@/lib/session.ts";
import { colors, iconSize, space } from "@/theme/tokens.ts";
import { useMenuPlace } from "./menu-nav.ts";
import { SheetDivider } from "./menu-row.tsx";

const SHEET_LEAD = space(9);

/** Whose mail the pages show, in the workspace menu: all the accounts or one. Nothing with only one. */
export function AccountChoices(props: { pick: (then: () => void) => void }) {
  const place = useMenuPlace();
  const user = useSession().data?.user;
  const you = user?.name || user?.email || "";
  const mailboxes = useMailboxes().data ?? [];
  const faces: ClusterFace[] = mailboxes.map((mailbox) => ({
    key: mailbox.id,
    name: mailboxName(mailbox, you),
    mailbox,
  }));
  const picked = mailboxes.find((box) => box.id === place.mailbox);
  const choose = (mailbox: string | null) => props.pick(() => place.openMail({ mailbox }));
  if (mailboxes.length < 2) return null;
  return (
    <>
      <SheetDivider />
      <ChoiceRow
        lead={<MailboxCluster faces={faces} size={SHEET_LEAD} />}
        name="All accounts"
        chosen={!picked}
        onPress={() => choose(null)}
      />
      {mailboxes.map((mailbox) => {
        const name = mailboxName(mailbox, you);
        return (
          <ChoiceRow
            key={mailbox.id}
            lead={<MailboxAvatar mailbox={mailbox} name={name} size={SHEET_LEAD} />}
            name={name}
            detail={mailbox.address}
            chosen={mailbox.id === picked?.id}
            onPress={() => choose(mailbox.id)}
          />
        );
      })}
    </>
  );
}

/** A choice in a chooser sheet (a mailbox, a workspace): its avatar, name and any detail, a check on the current one. */
export function ChoiceRow(props: {
  lead: ReactNode;
  name: string;
  /** A second line under the name (a mailbox's address). */
  detail?: string;
  chosen: boolean;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <PressableRow
      shape="menu"
      style={[styles.choice, props.style]}
      onPress={props.onPress}
      accessibilityLabel={[props.name, props.detail].filter(Boolean).join(", ")}
    >
      {props.lead}
      <View style={styles.text}>
        <Text size="md" numberOfLines={1}>
          {props.name}
        </Text>
        {props.detail ? (
          <Text size="sm" tone="mutedForeground" numberOfLines={1}>
            {props.detail}
          </Text>
        ) : null}
      </View>
      <View style={styles.check}>
        {props.chosen ? <IconCircleCheck size={iconSize.md} color={colors.primary} /> : null}
      </View>
    </PressableRow>
  );
}

const styles = StyleSheet.create({
  choice: { paddingVertical: space(3.5) },
  text: { flex: 1, minWidth: 0, gap: space(0.5) },
  check: { width: iconSize.md, alignItems: "center" },
});
