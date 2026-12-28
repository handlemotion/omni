ALTER TABLE "mailbox_crm_sharing" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "crm_companies" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "crm_company_domains" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "crm_contracts" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "crm_deal_people" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "crm_deals" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "crm_events" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "crm_notes" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "crm_people" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "crm_person_emails" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "crm_settings" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "crm_stages" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "crm_contract_people" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "crm_file_links" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "crm_deliverables" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "crm_milestones" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "crm_portals" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "crm_project_members" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "calendar_answers" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "calendar_attendees" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "calendar_booking_links" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "calendar_calendars" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "calendar_events" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "calendar_google_sync" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "calendar_member_prefs" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "calendar_parts" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "calendar_sweep" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "calendar_task_activity" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "calendar_tasks" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "meetings_actions" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "meetings_attendees" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "meetings_chunks" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "meetings_grants" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "meetings_groups" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "meetings_jobs" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "meetings_meetings" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "meetings_notes" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "meetings_segments" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "meetings_speakers" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "mailbox_crm_sharing" CASCADE;--> statement-breakpoint
DROP TABLE "crm_companies" CASCADE;--> statement-breakpoint
DROP TABLE "crm_company_domains" CASCADE;--> statement-breakpoint
DROP TABLE "crm_contracts" CASCADE;--> statement-breakpoint
DROP TABLE "crm_deal_people" CASCADE;--> statement-breakpoint
DROP TABLE "crm_deals" CASCADE;--> statement-breakpoint
DROP TABLE "crm_events" CASCADE;--> statement-breakpoint
DROP TABLE "crm_notes" CASCADE;--> statement-breakpoint
DROP TABLE "crm_people" CASCADE;--> statement-breakpoint
DROP TABLE "crm_person_emails" CASCADE;--> statement-breakpoint
DROP TABLE "crm_settings" CASCADE;--> statement-breakpoint
DROP TABLE "crm_stages" CASCADE;--> statement-breakpoint
DROP TABLE "crm_contract_people" CASCADE;--> statement-breakpoint
DROP TABLE "crm_file_links" CASCADE;--> statement-breakpoint
DROP TABLE "crm_deliverables" CASCADE;--> statement-breakpoint
DROP TABLE "crm_milestones" CASCADE;--> statement-breakpoint
DROP TABLE "crm_portals" CASCADE;--> statement-breakpoint
DROP TABLE "crm_project_members" CASCADE;--> statement-breakpoint
DROP TABLE "calendar_answers" CASCADE;--> statement-breakpoint
DROP TABLE "calendar_attendees" CASCADE;--> statement-breakpoint
DROP TABLE "calendar_booking_links" CASCADE;--> statement-breakpoint
DROP TABLE "calendar_calendars" CASCADE;--> statement-breakpoint
DROP TABLE "calendar_events" CASCADE;--> statement-breakpoint
DROP TABLE "calendar_google_sync" CASCADE;--> statement-breakpoint
DROP TABLE "calendar_member_prefs" CASCADE;--> statement-breakpoint
DROP TABLE "calendar_parts" CASCADE;--> statement-breakpoint
DROP TABLE "calendar_sweep" CASCADE;--> statement-breakpoint
DROP TABLE "calendar_task_activity" CASCADE;--> statement-breakpoint
DROP TABLE "calendar_tasks" CASCADE;--> statement-breakpoint
DROP TABLE "meetings_actions" CASCADE;--> statement-breakpoint
DROP TABLE "meetings_attendees" CASCADE;--> statement-breakpoint
DROP TABLE "meetings_chunks" CASCADE;--> statement-breakpoint
DROP TABLE "meetings_grants" CASCADE;--> statement-breakpoint
DROP TABLE "meetings_groups" CASCADE;--> statement-breakpoint
DROP TABLE "meetings_jobs" CASCADE;--> statement-breakpoint
DROP TABLE "meetings_meetings" CASCADE;--> statement-breakpoint
DROP TABLE "meetings_notes" CASCADE;--> statement-breakpoint
DROP TABLE "meetings_segments" CASCADE;--> statement-breakpoint
DROP TABLE "meetings_speakers" CASCADE;--> statement-breakpoint
DROP INDEX "attachments_calendar_idx";--> statement-breakpoint
DROP TYPE "public"."mailbox_crm_sharing_level";--> statement-breakpoint
DROP TYPE "public"."crm_contract_status";--> statement-breakpoint
DROP TYPE "public"."crm_stage_kind";--> statement-breakpoint
DROP TYPE "public"."crm_deliverable_status";--> statement-breakpoint
DROP TYPE "public"."crm_milestone_status";--> statement-breakpoint
DROP TYPE "public"."crm_project_scope";--> statement-breakpoint
DROP TYPE "public"."calendar_attendee_role";--> statement-breakpoint
DROP TYPE "public"."calendar_event_source";--> statement-breakpoint
DROP TYPE "public"."calendar_event_status";--> statement-breakpoint
DROP TYPE "public"."calendar_part_outcome";--> statement-breakpoint
DROP TYPE "public"."calendar_response";--> statement-breakpoint
DROP TYPE "public"."calendar_task_activity_kind";--> statement-breakpoint
DROP TYPE "public"."calendar_task_priority";--> statement-breakpoint
DROP TYPE "public"."calendar_task_record_kind";--> statement-breakpoint
DROP TYPE "public"."calendar_task_status";--> statement-breakpoint
DROP TYPE "public"."meetings_access";--> statement-breakpoint
DROP TYPE "public"."meetings_action_kind";--> statement-breakpoint
DROP TYPE "public"."meetings_action_state";--> statement-breakpoint
DROP TYPE "public"."meetings_link_access";--> statement-breakpoint
DROP TYPE "public"."meetings_role";--> statement-breakpoint
DROP TYPE "public"."meetings_speaker_source";--> statement-breakpoint
DROP TYPE "public"."meetings_status";