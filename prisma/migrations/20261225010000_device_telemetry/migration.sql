-- AlterTable
ALTER TABLE "devices"
ADD COLUMN "last_ip" VARCHAR(64),
ADD COLUMN "local_ip" VARCHAR(64),
ADD COLUMN "network_type" VARCHAR(32),
ADD COLUMN "network_name" VARCHAR(120),
ADD COLUMN "isp" VARCHAR(120),
ADD COLUMN "location_city" VARCHAR(100),
ADD COLUMN "location_region" VARCHAR(100),
ADD COLUMN "location_country" VARCHAR(100),
ADD COLUMN "latitude" DOUBLE PRECISION,
ADD COLUMN "longitude" DOUBLE PRECISION,
ADD COLUMN "location_source" VARCHAR(32),
ADD COLUMN "battery_level" INTEGER;
