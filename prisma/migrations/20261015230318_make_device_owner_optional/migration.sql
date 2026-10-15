-- DropForeignKey
ALTER TABLE "devices" DROP CONSTRAINT "devices_owner_id_fkey";

-- AlterTable
ALTER TABLE "devices" ALTER COLUMN "owner_id" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "devices" ADD CONSTRAINT "devices_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
