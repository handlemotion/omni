import type { Db } from "./client.ts";
import { memberMail, userMail } from "./mail.ts";
import { memberStorage, userStorage } from "./storage.ts";
import { memberTalk } from "./talk.ts";

/** Everything a member of one workspace may read and change, module by module. */
export function forMember(db: Db, memberId: string) {
  return {
    ...memberMail(db, memberId),
    storage: memberStorage(db, memberId),
    talk: memberTalk(db, memberId),
  };
}

/**
 * What a person reaches across every workspace they belong to, or only `scopeOrgId`'s
 * (a session opened with a company's address).
 */
export function forUser(db: Db, userId: string, scopeOrgId?: string | null) {
  return {
    ...userMail(db, userId, scopeOrgId),
    storage: userStorage(db, userId, scopeOrgId),
  };
}
