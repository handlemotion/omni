import { describeDate, formatLongDate } from "./dates.ts";
import {
  decide,
  decideSent,
  decideStillOpen,
  type Decision,
  type Judgments,
  type SentJudgments,
} from "./decide.ts";
import {
  askGemini,
  choiceAnswer,
  geminiBody,
  GeminiError,
  nouls,
  type GeminiClient,
} from "./gemini.ts";
import { truncateToTokens } from "./policy.ts";
import {
  EARLIER_MESSAGE_TOKENS,
  EARLIER_MESSAGES,
  IS_VERIFICATION_CODE_QUESTION,
  JUDGMENTS,
  LABEL_YES,
  labelQuestion,
  LATEST_MESSAGE_TOKENS,
  MAX_ADDED_LABELS,
  MAX_LABEL_QUESTIONS,
  OTP_CHOICE_MIN,
  OTP_YES,
  READER_NOTE,
  SENT_JUDGMENTS,
  SENT_NOTE,
  SENT_QUESTIONS,
  stillOpenQuestion,
  TRIAGE_QUESTIONS,
  verificationCodeChoiceQuestion,
  type DecisionQuestion,
} from "./questions.ts";
import {
  NO_USAGE,
  type TriageAddress,
  type TriageInput,
  type TriageLabel,
  type TriageResult,
} from "./types.ts";

const MAX_RECIPIENTS = 10;
const MAX_ATTACHMENTS = 20;

function formatRecipients(
  list: readonly TriageAddress[] | undefined,
  selfAddresses?: ReadonlySet<string>,
) {
  if (!list?.length) return undefined;
  return list.slice(0, MAX_RECIPIENTS).map((recipient) => {
    if (selfAddresses?.has(recipient.address.toLowerCase())) return "the reader";
    return recipient.name ? `${recipient.name} <${recipient.address}>` : recipient.address;
  });
}

function recipientFields(input: TriageInput) {
  const to = formatRecipients(input.to, input.selfAddresses);
  const cc = formatRecipients(input.cc, input.selfAddresses);
  return {
    ...(to && { to }),
    ...(cc && { cc }),
    ...(!input.latestFromUs && input.readerRole && { reader_in: input.readerRole }),
  };
}

function dateFields(input: TriageInput) {
  if (!input.sentAt) return input.now ? { today: formatLongDate(input.now) } : {};
  if (input.now) {
    return {
      sent_date: describeDate(input.sentAt, input.now),
      today: formatLongDate(input.now),
    };
  }
  return { sent_date: formatLongDate(input.sentAt) };
}

function attachmentFields(input: TriageInput) {
  if (!input.attachments?.length) return {};
  return { attachments: input.attachments.slice(0, MAX_ATTACHMENTS).map((file) => file.filename) };
}

function earlierMessages(input: TriageInput) {
  const earlier = (input.earlierMessages ?? []).slice(-EARLIER_MESSAGES);
  if (earlier.length === 0) return {};
  return {
    earlier_messages: earlier.map((m) => ({
      from: m.fromUs ? "the reader" : m.from,
      text: truncateToTokens(m.text, EARLIER_MESSAGE_TOKENS),
    })),
  };
}

/**
 * State sent for a thread someone else wrote last. Untrusted text only ever lands in string
 * values, so JSON escaping keeps it from forging keys.
 */
export function triageState(input: TriageInput) {
  const list = input.list ?? {};
  return {
    reader_note: READER_NOTE,
    sender: input.from.name
      ? { name: input.from.name, address: input.from.address }
      : { address: input.from.address },
    ...recipientFields(input),
    subject: input.subject,
    ...dateFields(input),
    ...attachmentFields(input),
    latest_message: truncateToTokens(input.latestText, LATEST_MESSAGE_TOKENS),
    ...(input.codeCandidates?.length ? { code_candidates: [...input.codeCandidates] } : {}),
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

export function sentState(input: TriageInput) {
  return {
    reader_note: SENT_NOTE,
    ...recipientFields(input),
    subject: input.subject,
    ...dateFields(input),
    ...attachmentFields(input),
    latest_message: truncateToTokens(input.latestText, LATEST_MESSAGE_TOKENS),
    thread: { message_count: input.messageCount, ...earlierMessages(input) },
  };
}

function labelQuestions(labels: readonly TriageLabel[] = []) {
  const asked = labels.slice(0, MAX_LABEL_QUESTIONS);
  const questions: Record<string, DecisionQuestion> = {};
  asked.forEach((label, i) => {
    questions[`label_${i}`] = labelQuestion(label.name, label.parent, label.description);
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

export function judgeRequest(input: TriageInput) {
  const questions: Record<string, DecisionQuestion> = input.latestFromUs
    ? { ...SENT_QUESTIONS }
    : { ...TRIAGE_QUESTIONS };
  if (input.quietDays !== undefined) {
    questions.still_open = stillOpenQuestion(input.quietDays, input.latestFromUs);
  }
  const candidates = input.latestFromUs ? [] : (input.codeCandidates ?? []);
  if (candidates.length >= 1) {
    questions.is_verification_code = IS_VERIFICATION_CODE_QUESTION;
  }
  if (candidates.length >= 2) {
    questions.verification_code = verificationCodeChoiceQuestion(candidates);
  }
  Object.assign(questions, labelQuestions(input.labels).questions);
  return { state: input.latestFromUs ? sentState(input) : triageState(input), questions };
}

export function triageBody(client: Pick<GeminiClient, "model">, input: TriageInput) {
  return geminiBody(client.model, judgeRequest(input));
}

type Answers = Awaited<ReturnType<typeof askGemini>>;

function decideOutcome(response: Answers, input: TriageInput) {
  const decision: Decision = input.latestFromUs
    ? decideSent(nouls(response, SENT_JUDGMENTS) as SentJudgments)
    : decide(nouls(response, JUDGMENTS) as Judgments);
  if (input.quietDays === undefined) return decision;
  return decideStillOpen(decision, nouls(response, ["still_open"]).still_open!);
}

function decideVerificationCode(response: Answers, input: TriageInput) {
  if (input.latestFromUs) return null;
  const candidates = input.codeCandidates ?? [];
  if (candidates.length === 0) return null;
  const isOtp = nouls(response, ["is_verification_code"]).is_verification_code!;
  if (isOtp < OTP_YES) return null;
  if (candidates.length === 1) return candidates[0] ?? null;
  const picked = choiceAnswer(response, "verification_code");
  return picked.probability >= OTP_CHOICE_MIN && candidates.includes(picked.choice)
    ? picked.choice
    : null;
}

function indexed(response: Answers, prefix: string, count: number) {
  return Object.values(
    nouls(
      response,
      Array.from({ length: count }, (_, i) => `${prefix}_${i}`),
    ),
  );
}

/**
 * Triage through Gemini Decision 2 judgments and the truth table. Errors throw so the queue
 * retries; only content Google's filters refuse falls back to no view.
 */
export async function triageWithGemini(client: GeminiClient, input: TriageInput) {
  let response: Answers;
  try {
    response = await askGemini(client, triageBody(client, input));
  } catch (error) {
    if (!(error instanceof GeminiError && error.blocked)) throw error;
    return {
      view: null,
      spam: false,
      confidence: 0,
      source: "fallback",
      usage: NO_USAGE,
      verificationCode: null,
    } satisfies TriageResult as TriageResult;
  }
  const { view, spam, confidence } = decideOutcome(response, input);
  const labels = labelQuestions(input.labels).asked;
  const verificationCode = decideVerificationCode(response, input);
  return {
    view,
    spam,
    confidence,
    source: "ai",
    usage: { tokensIn: response.usage.input_tokens, tokensOut: response.usage.output_tokens },
    model: response.model,
    verificationCode,
    ...(labels.length > 0 && {
      labelIds: pickLabels(labels, indexed(response, "label", labels.length)),
    }),
  } satisfies TriageResult;
}
