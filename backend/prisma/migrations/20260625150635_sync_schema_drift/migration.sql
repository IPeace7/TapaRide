-- CreateEnum
CREATE TYPE "WalletStatus" AS ENUM ('UNINITIALIZED', 'ACTIVE');

-- AlterEnum
ALTER TYPE "TicketStatus" ADD VALUE 'COMPLETED';

-- AlterTable
ALTER TABLE "Parcel" ADD COLUMN     "fee" INTEGER,
ADD COLUMN     "weight" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "Vehicle" ADD COLUMN     "amenities" TEXT[],
ADD COLUMN     "seatLayout" JSONB;

-- AlterTable
ALTER TABLE "Wallet" ADD COLUMN     "status" "WalletStatus" NOT NULL DEFAULT 'UNINITIALIZED';
