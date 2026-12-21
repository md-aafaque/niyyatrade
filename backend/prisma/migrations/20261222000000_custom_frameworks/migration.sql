-- AlterTable
ALTER TABLE "Framework" ADD COLUMN     "ownerId" UUID;

-- CreateIndex
CREATE INDEX "Framework_ownerId_idx" ON "Framework"("ownerId");

-- AddForeignKey
ALTER TABLE "Framework" ADD CONSTRAINT "Framework_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

