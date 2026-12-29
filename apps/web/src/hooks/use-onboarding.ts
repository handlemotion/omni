import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouter } from "@tanstack/react-router";
import {
  addDomainMutation,
  checkDomainMutation,
  claimExistingDomainMutation,
  createMailboxesMutation,
  createWorkspace,
  finishSetupMutation,
  onboardingExit,
  onboardingQuery,
  removeDomainMutation,
  requestDomainTransferMutation,
  rotateChallengeMutation,
  transferDomainMutation,
} from "../lib/onboarding.ts";
import { signOut } from "../lib/session.ts";
import { openWorkspace, workspacesQuery } from "../lib/workspaces.ts";

/** `{ canCreateOrganization, organization: { id, name, role, setup } | null, domains, mailboxes }`. */
export function useOnboarding(options?: { enabled?: boolean }) {
  return useQuery({ ...onboardingQuery(), ...options });
}

/** `mutate(name)` creates the workspace, makes you its owner and switches to it. */
export function useCreateWorkspace() {
  const client = useQueryClient();
  const router = useRouter();
  return useMutation({
    meta: { handlesError: true },
    mutationFn: (name: string) => createWorkspace(client, router, name),
  });
}

/** `mutate(domain)`: the domain with the DNS records to add (Purelymail) or none (own host). */
export function useAddDomain() {
  return useMutation(addDomainMutation(useQueryClient()));
}

/** `mutate(domainId)` re-checks every DNS record. */
export function useCheckDomain() {
  return useMutation(checkDomainMutation(useQueryClient()));
}

/** `mutate({ domainId, mailboxes, servers? })` creates the mailboxes and starts syncing them. */
export function useCreateMailboxes() {
  return useMutation(createMailboxesMutation(useQueryClient()));
}

/** `mutate()` finishes setup once a mailbox exists; then `/inbox` opens instead of onboarding. */
export function useFinishSetup() {
  return useMutation(finishSetupMutation(useQueryClient()));
}

/**
 * Onboarding's way back to the app: `{ exit, leave, isPending }`. `exit.kind` is `inbox` (the
 * active workspace is ready), `workspace` (switch to `exit.workspace`, which is ready) or
 * `sign-out` (no workspace to go to yet); `leave()` does it.
 */
export function useOnboardingExit() {
  const client = useQueryClient();
  const router = useRouter();
  const navigate = useNavigate();
  const status = useOnboarding();
  const workspaces = useQuery(workspacesQuery());
  const exit = onboardingExit(status.data, workspaces.data?.workspaces);
  const leave = useMutation({
    mutationFn: async () => {
      if (exit.kind === "inbox") await navigate({ to: "/" });
      else if (exit.kind === "workspace") await openWorkspace(client, router, exit.workspace);
      else await signOut(client, router);
    },
  });
  return { exit, leave: () => leave.mutate(), isPending: leave.isPending };
}

/**
 * `mutate(domainId)` removes a domain from the workspace: withdraws a claim that never verified,
 * or releases a verified one (owners only; refused while it has mailboxes).
 */
export function useRemoveDomain() {
  return useMutation(removeDomainMutation(useQueryClient()));
}

/** `mutate(domainId)` makes a new challenge value (the old one stops counting). */
export function useRotateChallenge() {
  return useMutation(rotateChallengeMutation(useQueryClient()));
}

/** `mutate(domain)`: moves a domain from another workspace the user manages into this one. */
export function useClaimExistingDomain() {
  return useMutation(claimExistingDomainMutation(useQueryClient()));
}

/** `mutate(domain)`: emails the owners of the workspace currently holding `domain`. */
export function useRequestDomainTransfer() {
  return useMutation(requestDomainTransferMutation());
}

/** `mutate({ id, organizationId })` moves a verified domain and its mailboxes to another workspace. */
export function useTransferDomain() {
  return useMutation(transferDomainMutation(useQueryClient()));
}
