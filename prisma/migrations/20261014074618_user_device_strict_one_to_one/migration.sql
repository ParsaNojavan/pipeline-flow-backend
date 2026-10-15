/*
  Warnings:

  - A unique constraint covering the columns `[owner_id]` on the table `devices` will be added. If there are existing duplicate values, this will fail.

*/
-- DropIndex
DROP INDEX "devices_owner_id_idx";

-- CreateIndex
CREATE UNIQUE INDEX "devices_owner_id_key" ON "devices"("owner_id");
