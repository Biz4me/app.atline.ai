-- CreateTable
CREATE TABLE "SocialMediaStore" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "postUrl" TEXT NOT NULL,
    "mediaPath" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SocialMediaStore_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SocialMediaStore_userId_platform_idx" ON "SocialMediaStore"("userId", "platform");

-- CreateIndex
CREATE UNIQUE INDEX "SocialMediaStore_userId_platform_postUrl_key" ON "SocialMediaStore"("userId", "platform", "postUrl");
