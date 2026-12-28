import { notAddresses, parseAddresses } from "@omni/mail-core/compose";
import { useState } from "react";
import { ChipButton } from "@/components/ui/chip-button.tsx";
import { RecipientField } from "./recipient-field.tsx";

interface Copies {
  to: string[];
  cc: string[];
  bcc: string[];
}

type Typed = Record<keyof Copies, string>;
const NOTHING_TYPED: Typed = { to: "", cc: "", bcc: "" };

const withTyped = (list: string[], typed: string) => [
  ...list,
  ...parseAddresses(typed).filter((a) => !list.some((v) => v.toLowerCase() === a.toLowerCase())),
];

/** Who a message goes to: the chips, what is typed after them, and both together (`final`). */
export function useRecipients(start: { to: string[]; cc: string[]; bcc?: string[] }) {
  const [list, setList] = useState<Copies>({ to: start.to, cc: start.cc, bcc: start.bcc ?? [] });
  const [typed, setTyped] = useState<Typed>(NOTHING_TYPED);
  const [initial, setInitial] = useState<Copies>(list);
  const [showCopies, setShowCopies] = useState(!!(start.cc.length || start.bcc?.length));
  const final: Copies = {
    to: withTyped(list.to, typed.to),
    cc: withTyped(list.cc, typed.cc),
    bcc: withTyped(list.bcc, typed.bcc),
  };
  return {
    list,
    typed,
    type: (field: keyof Copies, text: string) => setTyped((now) => ({ ...now, [field]: text })),
    final,
    unsendable: Object.values(typed).some((text) => notAddresses(text).length > 0),
    showCopies,
    showAll: () => setShowCopies(true),
    set: (next: Partial<Copies>) => setList((now) => ({ ...now, ...next })),
    changed:
      JSON.stringify(list) !== JSON.stringify(initial) ||
      Object.values(typed).some((text) => text.trim()),
    reset: (next: { to: string[]; cc: string[] }) => {
      const fresh = { to: next.to, cc: next.cc, bcc: [] };
      setList(fresh);
      setTyped(NOTHING_TYPED);
      setInitial(fresh);
      if (next.cc.length) setShowCopies(true);
    },
  };
}

export type RecipientsState = ReturnType<typeof useRecipients>;

/** To, with Cc and Bcc once asked for or when either has someone. */
export function Recipients(props: {
  state: RecipientsState;
  autoFocus?: boolean;
  names?: ReadonlyMap<string, string>;
}) {
  const { state, names } = props;
  return (
    <>
      <RecipientField
        label="To"
        value={state.list.to}
        text={state.typed.to}
        onText={(text) => state.type("to", text)}
        autoFocus={props.autoFocus}
        onChange={(to) => state.set({ to })}
        names={names}
        end={
          state.showCopies ? null : (
            <ChipButton label="Cc/Bcc" tone="primary" onPress={state.showAll} />
          )
        }
      />
      {state.showCopies ? (
        <>
          <RecipientField
            label="Cc"
            value={state.list.cc}
            text={state.typed.cc}
            onText={(text) => state.type("cc", text)}
            onChange={(cc) => state.set({ cc })}
            names={names}
          />
          <RecipientField
            label="Bcc"
            value={state.list.bcc}
            text={state.typed.bcc}
            onText={(text) => state.type("bcc", text)}
            onChange={(bcc) => state.set({ bcc })}
            names={names}
          />
        </>
      ) : null}
    </>
  );
}
