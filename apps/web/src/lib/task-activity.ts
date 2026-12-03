import { queryOptions } from "@tanstack/react-query";
import type { Api } from "@omni/client";
import type { InferResponseType } from "hono/client";
import { api, call } from "./api.ts";
import { calendarTaskKeys } from "./calendar-tasks.ts";
import { settledId } from "./task-pending.ts";

type CalendarTaskActivityResponse = InferResponseType<
  Api["calendar"]["tasks"][":id"]["activity"]["$get"],
  200
>;
export type TaskActivityItem = CalendarTaskActivityResponse["items"][number];

const taskActivityKey = (id: string) => [...calendarTaskKeys.one(id), "activity"] as const;

export const taskActivityQuery = (id: string) =>
  queryOptions({
    queryKey: taskActivityKey(id),
    queryFn: async ({ signal }) =>
      call(
        api.calendar.tasks[":id"].activity.$get(
          { param: { id: await settledId(id) } },
          { init: { signal } },
        ),
      ),
    select: (data) => data.items,
  });
