-- CreateTable
CREATE TABLE "Team" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "deleted" BOOLEAN NOT NULL DEFAULT false,
    "points" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Team_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GameSession" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "state" JSONB NOT NULL,

    CONSTRAINT "GameSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamAccess" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "teamId" TEXT,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "device" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revoked" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "TeamAccess_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GameQuiz" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "topicId" TEXT NOT NULL,
    "questions" JSONB NOT NULL,

    CONSTRAINT "GameQuiz_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GameRound" (
    "id" TEXT NOT NULL,
    "quizId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "status" TEXT NOT NULL,

    CONSTRAINT "GameRound_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BuzzEvent" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "roundId" TEXT NOT NULL,
    "accessId" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "position" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',

    CONSTRAINT "BuzzEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScoreEvent" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "sessionId" TEXT,
    "topicId" TEXT,
    "roundId" TEXT,
    "type" TEXT NOT NULL,
    "delta" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "requestId" TEXT,
    "reversalOf" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScoreEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TeamAccess_secret_key" ON "TeamAccess"("secret");

-- CreateIndex
CREATE INDEX "TeamAccess_teamId_idx" ON "TeamAccess"("teamId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamAccess_sessionId_teamId_key" ON "TeamAccess"("sessionId", "teamId");

-- CreateIndex
CREATE INDEX "GameQuiz_sessionId_idx" ON "GameQuiz"("sessionId");

-- CreateIndex
CREATE UNIQUE INDEX "GameRound_quizId_position_key" ON "GameRound"("quizId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "BuzzEvent_roundId_accessId_key" ON "BuzzEvent"("roundId", "accessId");

-- CreateIndex
CREATE UNIQUE INDEX "BuzzEvent_roundId_position_key" ON "BuzzEvent"("roundId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "BuzzEvent_accessId_clientId_key" ON "BuzzEvent"("accessId", "clientId");

-- CreateIndex
CREATE UNIQUE INDEX "ScoreEvent_requestId_key" ON "ScoreEvent"("requestId");

-- CreateIndex
CREATE UNIQUE INDEX "ScoreEvent_reversalOf_key" ON "ScoreEvent"("reversalOf");

-- CreateIndex
CREATE INDEX "ScoreEvent_teamId_createdAt_idx" ON "ScoreEvent"("teamId", "createdAt");

-- CreateIndex
CREATE INDEX "ScoreEvent_sessionId_roundId_idx" ON "ScoreEvent"("sessionId", "roundId");

-- AddForeignKey
ALTER TABLE "TeamAccess" ADD CONSTRAINT "TeamAccess_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "GameSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamAccess" ADD CONSTRAINT "TeamAccess_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameQuiz" ADD CONSTRAINT "GameQuiz_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "GameSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameRound" ADD CONSTRAINT "GameRound_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "GameQuiz"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BuzzEvent" ADD CONSTRAINT "BuzzEvent_roundId_fkey" FOREIGN KEY ("roundId") REFERENCES "GameRound"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BuzzEvent" ADD CONSTRAINT "BuzzEvent_accessId_fkey" FOREIGN KEY ("accessId") REFERENCES "TeamAccess"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScoreEvent" ADD CONSTRAINT "ScoreEvent_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScoreEvent" ADD CONSTRAINT "ScoreEvent_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "GameSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScoreEvent" ADD CONSTRAINT "ScoreEvent_roundId_fkey" FOREIGN KEY ("roundId") REFERENCES "GameRound"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Only one current winning attempt per round and one display access per session.
CREATE UNIQUE INDEX "BuzzEvent_winner" ON "BuzzEvent" ("roundId") WHERE "status" = 'correct';
CREATE UNIQUE INDEX "TeamAccess_display" ON "TeamAccess" ("sessionId") WHERE "teamId" IS NULL;
