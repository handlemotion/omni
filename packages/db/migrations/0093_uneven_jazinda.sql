CREATE TABLE "thread_label_dismissals" (
	"org_id" text NOT NULL,
	"thread_id" text NOT NULL,
	"label_id" text NOT NULL,
	"member_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "thread_label_dismissals_thread_id_label_id_pk" PRIMARY KEY("thread_id","label_id")
);
--> statement-breakpoint
ALTER TABLE "threads" ADD COLUMN "triage_checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "thread_label_dismissals" ADD CONSTRAINT "thread_label_dismissals_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thread_label_dismissals" ADD CONSTRAINT "thread_label_dismissals_thread_id_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thread_label_dismissals" ADD CONSTRAINT "thread_label_dismissals_label_id_labels_id_fk" FOREIGN KEY ("label_id") REFERENCES "public"."labels"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thread_label_dismissals" ADD CONSTRAINT "thread_label_dismissals_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "thread_label_dismissals_label_idx" ON "thread_label_dismissals" USING btree ("label_id");--> statement-breakpoint
CREATE INDEX "thread_label_dismissals_member_idx" ON "thread_label_dismissals" USING btree ("member_id");--> statement-breakpoint
CREATE INDEX "threads_triage_recheck_idx" ON "threads" USING btree ("triage_checked_at") WHERE "threads"."triage_source" = 'ai' and "threads"."triage" in ('needs_reply', 'waiting_on_them');