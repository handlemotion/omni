import { useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { colors } from "@/theme/tokens.ts";
import { ComposeButton } from "./compose-button.tsx";
import { useMenu } from "./menu-context.tsx";
import { RootMenu } from "./root-menu.tsx";
import { SearchBar } from "./search-bar.tsx";
import { TopBar } from "./top-bar.tsx";

/**
 * The root: the line of views over the pages, New message floating at the bottom right. An open
 * search takes the place of both, and the menu floats over all of it. Conversations and the composer are pushed over it.
 */
export function RootPage(props: {
  views: ReactNode;
  /** Whether the shown page's rows have gone under the top. */
  scrolled: boolean;
  children: ReactNode;
}) {
  const { searching } = useMenu();
  const [menu, setMenu] = useState(false);
  return (
    <View style={styles.page}>
      {props.children}
      {searching ? null : (
        <TopBar views={props.views} scrolled={props.scrolled} onMenu={() => setMenu(true)} />
      )}
      <ComposeButton />
      <SearchBar />
      <RootMenu isOpen={menu} onClose={() => setMenu(false)} />
    </View>
  );
}

const styles = StyleSheet.create({ page: { flex: 1, backgroundColor: colors.background } });
