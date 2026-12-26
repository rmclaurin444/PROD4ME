-- Cached unread count per participant. Incremented in the send transaction,
-- reset on read; the unread badge then reads only the caller's participant rows.
ALTER TABLE "ConversationParticipant" ADD COLUMN "unreadCount" INTEGER NOT NULL DEFAULT 0;

UPDATE "ConversationParticipant" cp
SET "unreadCount" = (
  SELECT COUNT(*)::int
  FROM "Message" m
  WHERE m."conversationId" = cp."conversationId"
    AND m."senderId" <> cp."userId"
    AND m."createdAt" > COALESCE(cp."lastReadAt", to_timestamp(0))
);
