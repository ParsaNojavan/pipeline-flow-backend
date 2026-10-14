-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'SUPER');

-- CreateEnum
CREATE TYPE "ValveState" AS ENUM ('OPEN', 'CLOSE');

-- CreateEnum
CREATE TYPE "CommandType" AS ENUM ('VALVE_OPEN', 'VALVE_CLOSE', 'REBOOT_DEVICE');

-- CreateEnum
CREATE TYPE "CommandStatus" AS ENUM ('PENDING', 'SENT', 'ACKNOWLEDGED', 'FAILED');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "full_name" TEXT NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "user_role" "Role" NOT NULL DEFAULT 'ADMIN',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "devices" (
    "id" UUID NOT NULL,
    "mac_address" VARCHAR(64) NOT NULL,
    "name" VARCHAR(255),
    "owner_id" UUID NOT NULL,
    "sim_phone_number" VARCHAR(32),
    "firmware_version" VARCHAR(64),
    "current_valve_state" "ValveState" NOT NULL DEFAULT 'CLOSE',
    "is_online" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "telemetry_logs" (
    "id" UUID NOT NULL,
    "date_time" TIMESTAMP(3) NOT NULL,
    "device_id" UUID NOT NULL,
    "flow_rate" DOUBLE PRECISION NOT NULL,
    "signal_strength" INTEGER,

    CONSTRAINT "telemetry_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "command_logs" (
    "id" UUID NOT NULL,
    "device_id" UUID NOT NULL,
    "issuer_user_id" UUID,
    "command_type" "CommandType" NOT NULL,
    "command_status" "CommandStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acknowledge_at" TIMESTAMP(3),

    CONSTRAINT "command_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "devices_mac_address_key" ON "devices"("mac_address");

-- CreateIndex
CREATE INDEX "devices_owner_id_idx" ON "devices"("owner_id");

-- CreateIndex
CREATE INDEX "telemetry_logs_device_id_date_time_idx" ON "telemetry_logs"("device_id", "date_time" DESC);

-- CreateIndex
CREATE INDEX "command_logs_device_id_command_status_idx" ON "command_logs"("device_id", "command_status");

-- CreateIndex
CREATE INDEX "command_logs_issuer_user_id_idx" ON "command_logs"("issuer_user_id");

-- AddForeignKey
ALTER TABLE "devices" ADD CONSTRAINT "devices_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "telemetry_logs" ADD CONSTRAINT "telemetry_logs_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "command_logs" ADD CONSTRAINT "command_logs_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "command_logs" ADD CONSTRAINT "command_logs_issuer_user_id_fkey" FOREIGN KEY ("issuer_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
