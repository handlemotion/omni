import { TASK_ERROR_TEXT, errorText } from "@omni/client";
import { appToast } from "@/components/ui/toast";

const taskErrorText = (error: unknown, fallback: string) =>
  errorText(TASK_ERROR_TEXT, error, fallback);

export function taskErrorToast(error: unknown, fallback: string) {
  appToast.error(taskErrorText(error, fallback));
}
