import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import { useState } from "react";
import {
  IconBlockquote,
  IconBold,
  IconBulletList,
  IconClearFormat,
  IconItalic,
  IconLink,
  IconNumberedList,
  IconStrike,
  IconUnderline,
} from "@/components/icons/central";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverTrigger } from "@/components/ui/popover";
import { TextField } from "@/components/ui/text-field";
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip";

const TOOLS = [
  {
    name: "bold",
    label: "Bold",
    icon: IconBold,
    run: (e: Editor) => e.chain().focus().toggleBold().run(),
  },
  {
    name: "italic",
    label: "Italic",
    icon: IconItalic,
    run: (e: Editor) => e.chain().focus().toggleItalic().run(),
  },
  {
    name: "underline",
    label: "Underline",
    icon: IconUnderline,
    run: (e: Editor) => e.chain().focus().toggleUnderline().run(),
  },
  {
    name: "strike",
    label: "Strikethrough",
    icon: IconStrike,
    run: (e: Editor) => e.chain().focus().toggleStrike().run(),
  },
  {
    name: "bulletList",
    label: "Bulleted list",
    icon: IconBulletList,
    run: (e: Editor) => e.chain().focus().toggleBulletList().run(),
  },
  {
    name: "orderedList",
    label: "Numbered list",
    icon: IconNumberedList,
    run: (e: Editor) => e.chain().focus().toggleOrderedList().run(),
  },
  {
    name: "blockquote",
    label: "Quote",
    icon: IconBlockquote,
    run: (e: Editor) => e.chain().focus().toggleBlockquote().run(),
  },
] as const;

/** An icon button of the composer; `pressed` makes it a toggle. */
export function ComposerAction(props: {
  label: string;
  pressed?: boolean | undefined;
  onPress?: () => void;
  children: React.ReactNode;
}) {
  return (
    <TooltipTrigger delay={400}>
      <Button
        intent="ghost"
        size="sq-sm"
        aria-label={props.label}
        aria-pressed={props.pressed}
        className={props.pressed ? "bg-accent text-foreground" : "text-muted-foreground"}
        onPress={props.onPress}
      >
        {props.children}
      </Button>
      <Tooltip>{props.label}</Tooltip>
    </TooltipTrigger>
  );
}

/** Formatting for the message body: marks, lists, quote, link and a way back to plain text. */
export function FormatBar({ editor }: { editor: Editor }) {
  const active = useEditorState({
    editor,
    selector: ({ editor: e }) => TOOLS.filter((tool) => e.isActive(tool.name)).map((t) => t.name),
  });
  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      className="flex items-center gap-0.5 overflow-x-auto px-2 py-1"
    >
      {TOOLS.map((tool) => (
        <ComposerAction
          key={tool.name}
          label={tool.label}
          pressed={active.includes(tool.name)}
          onPress={() => tool.run(editor)}
        >
          <tool.icon />
        </ComposerAction>
      ))}
      <LinkAction editor={editor} />
      <ComposerAction
        label="Clear formatting"
        onPress={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}
      >
        <IconClearFormat />
      </ComposerAction>
    </div>
  );
}

const asUrl = (text: string) => {
  const typed = text.trim();
  if (!typed || /^(https?:|mailto:)/i.test(typed)) return typed;
  return /^[^\s/@]+@[^\s/@]+$/.test(typed) ? `mailto:${typed}` : `https://${typed}`;
};

function LinkAction({ editor }: { editor: Editor }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const linked = useEditorState({ editor, selector: ({ editor: e }) => e.isActive("link") });
  const apply = () => {
    const href = asUrl(url);
    const chain = editor.chain().focus().extendMarkRange("link");
    if (!href) chain.unsetLink().run();
    else if (editor.state.selection.empty && !linked) {
      chain
        .insertContent({
          type: "text",
          text: url.trim(),
          marks: [{ type: "link", attrs: { href } }],
        })
        .run();
    } else chain.setLink({ href }).run();
    setOpen(false);
  };
  return (
    <PopoverTrigger
      isOpen={open}
      onOpenChange={(next) => {
        if (next) setUrl((editor.getAttributes("link").href as string | undefined) ?? "");
        setOpen(next);
      }}
    >
      <Button
        intent="ghost"
        size="sq-sm"
        aria-label="Link"
        className={linked ? "bg-accent text-foreground" : "text-muted-foreground"}
      >
        <IconLink />
      </Button>
      <Popover aria-label="Link" placement="top" className="w-72 p-2">
        <form
          className="flex items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            event.stopPropagation();
            apply();
          }}
        >
          <TextField
            aria-label="Link address"
            value={url}
            onChange={setUrl}
            autoFocus
            className="min-w-0 flex-1"
          >
            <Input size="sm" placeholder="https://" />
          </TextField>
          <Button size="sm" type="submit">
            {url.trim() || !linked ? "Apply" : "Remove"}
          </Button>
        </form>
      </Popover>
    </PopoverTrigger>
  );
}
