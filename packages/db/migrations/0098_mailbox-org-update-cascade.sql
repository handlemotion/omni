ALTER TABLE "invitation_inboxes" DROP CONSTRAINT "invitation_inboxes_mailbox_org_fk";
--> statement-breakpoint
ALTER TABLE "mailbox_access" DROP CONSTRAINT "mailbox_access_mailbox_org_fk";
--> statement-breakpoint
ALTER TABLE "message_locations" DROP CONSTRAINT "message_locations_mailbox_org_fk";
--> statement-breakpoint
ALTER TABLE "messages" DROP CONSTRAINT "messages_mailbox_org_fk";
--> statement-breakpoint
ALTER TABLE "threads" DROP CONSTRAINT "threads_mailbox_org_fk";
--> statement-breakpoint
ALTER TABLE "drafts" DROP CONSTRAINT "drafts_mailbox_org_fk";
--> statement-breakpoint
ALTER TABLE "mail_actions" DROP CONSTRAINT "mail_actions_mailbox_org_fk";
--> statement-breakpoint
ALTER TABLE "signatures" DROP CONSTRAINT "signatures_mailbox_org_fk";
--> statement-breakpoint
ALTER TABLE "uploads" DROP CONSTRAINT "uploads_mailbox_org_fk";
--> statement-breakpoint
ALTER TABLE "business_hours" DROP CONSTRAINT "business_hours_mailbox_org_fk";
--> statement-breakpoint
ALTER TABLE "canned_replies" DROP CONSTRAINT "canned_replies_mailbox_org_fk";
--> statement-breakpoint
ALTER TABLE "conversation_events" DROP CONSTRAINT "conversation_events_mailbox_org_fk";
--> statement-breakpoint
ALTER TABLE "notes" DROP CONSTRAINT "notes_mailbox_org_fk";
--> statement-breakpoint
ALTER TABLE "sla_policies" DROP CONSTRAINT "sla_policies_mailbox_org_fk";
--> statement-breakpoint
ALTER TABLE "tags" DROP CONSTRAINT "tags_mailbox_org_fk";
--> statement-breakpoint
ALTER TABLE "thread_participants" DROP CONSTRAINT "thread_participants_mailbox_org_fk";
--> statement-breakpoint
ALTER TABLE "thread_participants_backfill" DROP CONSTRAINT "thread_participants_backfill_mailbox_org_fk";
--> statement-breakpoint
ALTER TABLE "list_unsubscribes" DROP CONSTRAINT "list_unsubscribes_mailbox_org_fk";
--> statement-breakpoint
ALTER TABLE "pending_mail_events" DROP CONSTRAINT "pending_mail_events_mailbox_org_fk";
--> statement-breakpoint
ALTER TABLE "invitation_inboxes" ADD CONSTRAINT "invitation_inboxes_mailbox_org_fk" FOREIGN KEY ("mailbox_id","org_id") REFERENCES "public"."mailboxes"("id","org_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "mailbox_access" ADD CONSTRAINT "mailbox_access_mailbox_org_fk" FOREIGN KEY ("mailbox_id","org_id") REFERENCES "public"."mailboxes"("id","org_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "message_locations" ADD CONSTRAINT "message_locations_mailbox_org_fk" FOREIGN KEY ("mailbox_id","org_id") REFERENCES "public"."mailboxes"("id","org_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_mailbox_org_fk" FOREIGN KEY ("mailbox_id","org_id") REFERENCES "public"."mailboxes"("id","org_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "threads" ADD CONSTRAINT "threads_mailbox_org_fk" FOREIGN KEY ("mailbox_id","org_id") REFERENCES "public"."mailboxes"("id","org_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "drafts" ADD CONSTRAINT "drafts_mailbox_org_fk" FOREIGN KEY ("mailbox_id","org_id") REFERENCES "public"."mailboxes"("id","org_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "mail_actions" ADD CONSTRAINT "mail_actions_mailbox_org_fk" FOREIGN KEY ("mailbox_id","org_id") REFERENCES "public"."mailboxes"("id","org_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "signatures" ADD CONSTRAINT "signatures_mailbox_org_fk" FOREIGN KEY ("mailbox_id","org_id") REFERENCES "public"."mailboxes"("id","org_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "uploads" ADD CONSTRAINT "uploads_mailbox_org_fk" FOREIGN KEY ("mailbox_id","org_id") REFERENCES "public"."mailboxes"("id","org_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "business_hours" ADD CONSTRAINT "business_hours_mailbox_org_fk" FOREIGN KEY ("mailbox_id","org_id") REFERENCES "public"."mailboxes"("id","org_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "canned_replies" ADD CONSTRAINT "canned_replies_mailbox_org_fk" FOREIGN KEY ("mailbox_id","org_id") REFERENCES "public"."mailboxes"("id","org_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "conversation_events" ADD CONSTRAINT "conversation_events_mailbox_org_fk" FOREIGN KEY ("mailbox_id","org_id") REFERENCES "public"."mailboxes"("id","org_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_mailbox_org_fk" FOREIGN KEY ("mailbox_id","org_id") REFERENCES "public"."mailboxes"("id","org_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "sla_policies" ADD CONSTRAINT "sla_policies_mailbox_org_fk" FOREIGN KEY ("mailbox_id","org_id") REFERENCES "public"."mailboxes"("id","org_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "tags" ADD CONSTRAINT "tags_mailbox_org_fk" FOREIGN KEY ("mailbox_id","org_id") REFERENCES "public"."mailboxes"("id","org_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "thread_participants" ADD CONSTRAINT "thread_participants_mailbox_org_fk" FOREIGN KEY ("mailbox_id","org_id") REFERENCES "public"."mailboxes"("id","org_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "thread_participants_backfill" ADD CONSTRAINT "thread_participants_backfill_mailbox_org_fk" FOREIGN KEY ("mailbox_id","org_id") REFERENCES "public"."mailboxes"("id","org_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "list_unsubscribes" ADD CONSTRAINT "list_unsubscribes_mailbox_org_fk" FOREIGN KEY ("mailbox_id","org_id") REFERENCES "public"."mailboxes"("id","org_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "pending_mail_events" ADD CONSTRAINT "pending_mail_events_mailbox_org_fk" FOREIGN KEY ("mailbox_id","org_id") REFERENCES "public"."mailboxes"("id","org_id") ON DELETE cascade ON UPDATE cascade;