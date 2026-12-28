import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { appToast } from "@/components/ui/toast";
import { useAnswerInvite, useThreadInvites } from "@/hooks/use-invites.ts";
import { TIME } from "@/lib/dates.ts";
import type { CalendarEvent, InviteAnswer } from "@/lib/invites.ts";

const ANSWERS: { response: InviteAnswer; label: string }[] = [
  { response: "accepted", label: "Yes" },
  { response: "declined", label: "No" },
  { response: "tentative", label: "Maybe" },
];

const dayAndTime = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
const dayOnly = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  month: "short",
  day: "numeric",
});

function whenOf(event: Pick<CalendarEvent, "start" | "end" | "allDay" | "startDay" | "endDay">) {
  if (event.allDay && event.startDay) {
    const [y = 0, m = 1, d = 1] = event.startDay.split("-").map(Number);
    return dayOnly.format(new Date(y, m - 1, d));
  }
  return `${dayAndTime.format(new Date(event.start))} – ${TIME.format(new Date(event.end))}`;
}

const answerable = (event: CalendarEvent) =>
  !event.organizing && event.myResponse !== null && event.status !== "cancelled";

function AnswerButtons({ event }: { event: CalendarEvent }) {
  const answer = useAnswerInvite();
  return (
    <div className="flex gap-1.5" role="group" aria-label="Answer">
      {ANSWERS.map(({ response, label }) => (
        <Button
          key={response}
          size="sm"
          intent={event.myResponse === response ? "primary" : "outline"}
          aria-pressed={event.myResponse === response}
          isPending={answer.isPending && answer.variables?.response === response}
          onPress={() =>
            answer.mutate(
              { id: event.id, response },
              { onError: () => appToast.error("The answer was not sent") },
            )
          }
        >
          {label}
        </Button>
      ))}
    </div>
  );
}

const CALENDAR_TYPES = new Set(["text/calendar", "application/ics"]);

/** Whether a message carries an invitation (a `text/calendar` part or an `.ics` file). */
export const carriesInvite = (attachments: readonly { mimeType: string; filename: string }[]) =>
  attachments.some(
    (a) =>
      CALENDAR_TYPES.has(a.mimeType.toLowerCase()) || a.filename.toLowerCase().endsWith(".ics"),
  );

/** The invitation a message carries, above its text: what, when, and Yes, No, Maybe. */
export function InviteCard({ threadId, messageId }: { threadId: string; messageId: string }) {
  const invites = useThreadInvites(threadId).data ?? [];
  const invite = invites.find((i) => i.messageId === messageId);
  if (!invite) return null;
  const { event } = invite;
  return (
    <Card role="group" aria-label={`Invitation: ${event.title}`}>
      <CardContent className="flex flex-col gap-2 py-3">
        <div className="flex items-baseline gap-2">
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{event.title}</span>
          {event.status === "cancelled" && <Badge intent="danger">Cancelled</Badge>}
        </div>
        <span className="text-sm text-muted-foreground tabular-nums">{whenOf(event)}</span>
        {event.location && <span className="text-sm text-muted-foreground">{event.location}</span>}
        {answerable(event) && invite.method !== "CANCEL" && <AnswerButtons event={event} />}
      </CardContent>
    </Card>
  );
}
