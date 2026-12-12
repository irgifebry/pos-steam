ALTER TABLE "payments" ADD COLUMN "shift_id" text;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_shift_id_cash_shifts_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."cash_shifts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cash_shifts_outlet_open_unique" ON "cash_shifts" USING btree ("outlet_id") WHERE "cash_shifts"."closed_by" is null;--> statement-breakpoint
CREATE INDEX "payments_shift_idx" ON "payments" USING btree ("shift_id");