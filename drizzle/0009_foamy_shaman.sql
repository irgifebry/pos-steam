ALTER TABLE "orders" DROP CONSTRAINT "orders_client_id_unique";--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_outlet_client_unique" UNIQUE("outlet_id","client_id");