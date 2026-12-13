ALTER TABLE "orders" ADD CONSTRAINT "orders_status_valid" CHECK ("orders"."status" in ('menunggu', 'proses', 'selesai', 'paid', 'dibatalkan'));--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_vehicle_type_valid" CHECK ("orders"."vehicle_type" in ('motor', 'mobil'));--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_method_valid" CHECK ("payments"."method" in ('tunai', 'transfer'));--> statement-breakpoint
ALTER TABLE "service_packages" ADD CONSTRAINT "service_packages_vehicle_type_valid" CHECK ("service_packages"."vehicle_type" in ('motor', 'mobil'));--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_role_valid" CHECK ("user"."role" in ('admin'));--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_vehicle_type_valid" CHECK ("vehicles"."vehicle_type" in ('motor', 'mobil'));