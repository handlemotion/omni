import {
  decide,
  decideSent,
  decideStillOpen,
  type Decision,
  type Judgments,
  type SentJudgments,
} from "./decide.ts";
import { askGemini, geminiBody, GeminiError, type GeminiClient } from "./gemini.ts";
import {
  decidePriority,
  pickAssignee,
  pickTags,
  tagQuestions,
  teammateQuestions,
  type PriorityJudgments,
} from "./helpdesk.ts";
import { ask, nouls, type JevClient } from "./jev.ts";
import { truncateToTokens } from "./policy.ts";
import {
  JEV_EARLIER_MESSAGE_TOKENS,
  JEV_EARLIER_MESSAGES,
  JEV_LATEST_MESSAGE_TOKENS,
  JUDGMENTS,
  LABEL_YES,
  labelQuestion,
  MAX_ADDED_LABELS,
  MAX_LABEL_QUESTIONS,
  PRIORITY_JUDGMENTS,
  PRIORITY_QUESTIONS,
  READER_NOTE,
  SENT_JUDGMENTS,
  SENT_NOTE,
  SENT_QUESTIONS,
  stillOpenQuestion,
  TRIAGE_QUESTIONS,
  type NoulQuestion,
} from "./questions.ts";
import { NO_USAGE, type TriageInput, type TriageLabel, type TriageResult } from "./types.ts";

/** A model that answers typed yes/no questions with probabilities. */
export type JudgeClient = GeminiClient | JevClient;

function earlierMessages(input: TriageInput) {
  const earlier = (input.earlierMessages ?? []).slice(-JEV_EARLIER_MESSAGES);
  if (earlier.length === 0) return {};
  return {
    earlier_messages: earlier.map((m) => ({
      from: m.fromUs ? "the reader" : m.from,
      text: truncateToTokens(m.text, JEV_EARLIER_MESSAGE_TOKENS),
    })),
  };
}

/**
 * What a person would look at to sort a thread someone else wrote last. Built field by field
 * from the spec's triage inputs: never HTML, attachments, or anything else the caller's object
 * happens to carry. Untrusted text only ever lands in string values, so JSON escaping keeps it
 * from forging keys.
 */
export function triageState(input: TriageInput) {
  const list = input.list ?? {};
  return {
    reader_note: READER_NOTE,
    sender: input.from.name
      ? { name: input.from.name, address: input.from.address }
      : { address: input.from.address },
    subject: input.subject,
    latest_message: truncateToTokens(input.latestText, JEV_LATEST_MESSAGE_TOKENS),
    thread: {
      message_count: input.messageCount,
      reader_has_replied_before: input.repliedBefore,
      ...earlierMessages(input),
    },
    mail_headers: {
      has_list_unsubscribe: list.listUnsubscribe ?? false,
      ...(list.listId && { list_id: list.listId }),
      ...(list.precedence && { precedence: list.precedence }),
      ...(list.autoSubmitted && { auto_submitted: list.autoSubmitted }),
    },
  };
}

/**
 * What a person would look at to tell whether the reader's own latest message asks for
 * something. No sender (it is the reader) and no list headers (the reader's own mail).
 */
export function sentState(input: TriageInput) {
  return {
    reader_note: SENT_NOTE,
    subject: input.subject,
    latest_message: truncateToTokens(input.latestText, JEV_LATEST_MESSAGE_TOKENS),
    thread: { message_count: input.messageCount, ...earlierMessages(input) },
  };
}

function labelQuestions(labels: readonly TriageLabel[] = []) {
  const asked = labels.slice(0, MAX_LABEL_QUESTIONS);
  const questions: Record<string, NoulQuestion> = {};
  asked.forEach((label, i) => {
    questions[`label_${i}`] = labelQuestion(label.name, label.parent);
  });
  return { asked, questions };
}

/** Each member's likeliest labels at or above `LABEL_YES`, at most `MAX_ADDED_LABELS` apiece. */
export function pickLabels(asked: readonly TriageLabel[], probabilities: readonly number[]) {
  const added = new Map<string, number>();
  return asked
    .map((label, i) => ({ label, p: probabilities[i] ?? 0 }))
    .filter(({ p }) => p >= LABEL_YES)
    .sort((a, b) => b.p - a.p)
    .filter(({ label }) => {
      const count = (added.get(label.memberId) ?? 0) + 1;
      added.set(label.memberId, count);
      return count <= MAX_ADDED_LABELS;
    })
    .map(({ label }) => label.id) satisfies string[];
}

/**
 * What triage sends, before a provider's own envelope. Everything asked about a thread goes in one
 * request, so the state is read and paid for once: the lane, a customer message's priority and
 * tags, the members' labels, and on a re-check whether the thread is still open.
 */
export function judgeRequest(input: TriageInput) {
  const questions: Record<string, NoulQuestion> = input.latestFromUs
    ? { ...SENT_QUESTIONS }
    : { ...TRIAGE_QUESTIONS };
  if (input.helpdesk && !input.latestFromUs) {
    Object.assign(
      questions,
      PRIORITY_QUESTIONS,
      tagQuestions(input.helpdesk.tags).questions,
      teammateQuestions(input.helpdesk.teammates).questions,
    );
  }
  if (input.quietDays !== undefined) {
    questions.still_open = stillOpenQuestion(input.quietDays, input.latestFromUs);
  }
  Object.assign(questions, labelQuestions(input.labels).questions);
  return { state: input.latestFromUs ? sentState(input) : triageState(input), questions };
}

/** The exact body `client` sends for `input`. Exported so callers can log or replay it. */
export function triageBody(client: Pick<JudgeClient, "provider" | "model">, input: TriageInput) {
  const request = judgeRequest(input);
  return client.provider === "gemini"
    ? geminiBody(client.model, request)
    : { model: client.model, ...request };
}

type Answers = Awaited<ReturnType<typeof ask>>;

function askJudge(client: JudgeClient, input: TriageInput) {
  return client.provider === "gemini"
    ? askGemini(client, geminiBody(client.model, judgeRequest(input)))
    : ask(client, triageBody(client, input));
}

function decideLane(response: Answers, input: TriageInput) {
  const decision: Decision = input.latestFromUs
    ? decideSent(nouls(response, SENT_JUDGMENTS) as SentJudgments)
    : decide(nouls(response, JUDGMENTS) as Judgments);
  if (input.quietDays === undefined) return decision;
  return decideStillOpen(decision, nouls(response, ["still_open"]).still_open!);
}

function indexed(response: Answers, prefix: string, count: number) {
  return Object.values(
    nouls(
      response,
      Array.from({ length: count }, (_, i) => `${prefix}_${i}`),
    ),
  );
}

function judgeHelpdesk(
  response: Answers,
  helpdesk: NonNullable<TriageInput["helpdesk"]>,
  bucket: TriageResult["bucket"],
) {
  const tags = tagQuestions(helpdesk.tags).asked;
  const team = teammateQuestions(helpdesk.teammates).asked;
  return {
    priority: decidePriority(nouls(response, PRIORITY_JUDGMENTS) as PriorityJudgments, bucket),
    tagIds: pickTags(tags, indexed(response, "tag", tags.length)),
    assigneeId: pickAssignee(team, indexed(response, "teammate", team.length), bucket),
  } satisfies TriageResult["helpdesk"];
}

/**
 * Triage through a model's judgments and the truth table. Errors throw, so the queue retries;
 * only an email Google's filters refuse, which no retry changes, falls back to no lane.
 */
export async function triageWithJudge(client: JudgeClient, input: TriageInput) {
  let response: Answers;
  try {
    response = await askJudge(client, input);
  } catch (error) {
    if (!(error instanceof GeminiError && error.blocked)) throw error;
    return {
      bucket: null,
      confidence: 0,
      source: "fallback",
      usage: NO_USAGE,
    } satisfies TriageResult as TriageResult;
  }
  const { bucket, confidence } = decideLane(response, input);
  const labels = labelQuestions(input.labels).asked;
  const result: TriageResult = {
    bucket,
    confidence,
    source: "ai",
    usage: { tokensIn: response.usage.input_tokens, tokensOut: response.usage.output_tokens },
    model: response.model,
    ...(labels.length > 0 && {
      labelIds: pickLabels(labels, indexed(response, "label", labels.length)),
    }),
    ...(input.helpdesk &&
      !input.latestFromUs && { helpdesk: judgeHelpdesk(response, input.helpdesk, bucket) }),
  };
  return result;
}
