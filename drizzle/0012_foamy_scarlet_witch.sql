ALTER TABLE "customers" ADD COLUMN "outlet_id" text;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "outlet_id" text;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_outlet_id_outlets_id_fk" FOREIGN KEY ("outlet_id") REFERENCES "public"."outlets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_outlet_id_outlets_id_fk" FOREIGN KEY ("outlet_id") REFERENCES "public"."outlets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
UPDATE "customers" SET "outlet_id" = (SELECT "id" FROM "outlets" ORDER BY "created_at" ASC LIMIT 1) WHERE "outlet_id" IS NULL;--> statement-breakpoint
UPDATE "vehicles" SET "outlet_id" = (SELECT "id" FROM "outlets" ORDER BY "created_at" ASC LIMIT 1) WHERE "outlet_id" IS NULL;--> statement-breakpoint
ALTER TABLE "customers" ALTER COLUMN "outlet_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicles" ALTER COLUMN "outlet_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicles" DROP CONSTRAINT "vehicles_plate_unique";--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_outlet_plate_unique" UNIQUE("outlet_id","plate");
