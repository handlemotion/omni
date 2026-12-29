import {
  SettingsKitProvider,
  type ButtonProps as SkButtonProps,
  type InlineSelectProps as SkInlineSelectProps,
  type SettingsKitComponents,
  type SettingsKitToastAdapter,
  type TextInputProps as SkTextInputProps,
  type ToggleSwitchProps as SkToggleSwitchProps,
} from "@handlemotion/settingskit";
import type { ReactNode } from "react";
import type { Key } from "react-aria-components/Collection";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Switch, SwitchField } from "@/components/ui/switch";
import { appToast } from "@/components/ui/toast";

const toastAdapter: SettingsKitToastAdapter = {
  success: (title, opts) =>
    appToast.success(title, {
      description: opts?.description,
      action: opts?.action?.onClick
        ? { label: opts.action.label, onClick: opts.action.onClick }
        : undefined,
      id: opts?.id === undefined ? undefined : String(opts.id),
      duration: opts?.duration,
    }),
  error: (title, opts) =>
    appToast.error(title, {
      description: opts?.description,
      action: opts?.action?.onClick
        ? { label: opts.action.label, onClick: opts.action.onClick }
        : undefined,
      id: opts?.id === undefined ? undefined : String(opts.id),
      duration: opts?.duration,
    }),
  dismiss: (id) => appToast.dismiss(id),
};

function WokButton({ variant = "default", disabled, onClick, children, ...rest }: SkButtonProps) {
  const intent = variant === "danger" ? "danger" : variant === "primary" ? "primary" : "outline";
  return (
    <Button
      intent={intent}
      size="sm"
      isDisabled={disabled}
      aria-label={rest["aria-label"]}
      className={rest.className}
      onPress={() => onClick?.(undefined as never)}
    >
      {children}
    </Button>
  );
}

function WokSwitch({ checked, onChange, disabled, ariaLabel }: SkToggleSwitchProps) {
  return (
    <SwitchField
      aria-label={ariaLabel}
      isSelected={checked}
      isDisabled={disabled}
      onChange={onChange}
    >
      <Switch />
    </SwitchField>
  );
}

function WokInput({ className, size: _size, value, defaultValue, ...props }: SkTextInputProps) {
  return (
    <Input
      {...props}
      className={className}
      value={value === undefined ? undefined : String(value)}
      defaultValue={defaultValue === undefined ? undefined : String(defaultValue)}
    />
  );
}

function WokSelect<T extends string>({
  value,
  options,
  onChange,
  disabled,
  ariaLabel,
}: SkInlineSelectProps<T>) {
  return (
    <Select
      aria-label={ariaLabel}
      className="w-auto min-w-28 max-w-56"
      isDisabled={disabled}
      value={value}
      onChange={(next: Key | null) => {
        const option = options.find((candidate) => candidate.value === next);
        if (option) onChange(option.value);
      }}
    >
      <SelectTrigger />
      <SelectContent items={options} popover={{ placement: "bottom end" }}>
        {(option) => (
          <SelectItem id={option.value} textValue={option.label}>
            {option.label}
          </SelectItem>
        )}
      </SelectContent>
    </Select>
  );
}

const components: SettingsKitComponents = {
  Button: WokButton,
  Switch: WokSwitch,
  Input: WokInput,
  Select: WokSelect,
};

/** Wires `@handlemotion/settingskit` to Wok's own controls and toasts. */
export function WokSettingsKitProvider({ children }: { children: ReactNode }) {
  return (
    <SettingsKitProvider components={components} toast={toastAdapter}>
      {children}
    </SettingsKitProvider>
  );
}
