-- AlterTable
ALTER TABLE "UserPreferences" ADD COLUMN     "coachGenre" TEXT NOT NULL DEFAULT 'homme',
ADD COLUMN     "coachVoixFemme" TEXT,
ADD COLUMN     "coachVoixHomme" TEXT;
