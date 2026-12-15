-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "NoteAccessLevel" AS ENUM ('VIEW', 'EDIT');

-- CreateEnum
CREATE TYPE "TimeEntrySource" AS ENUM ('TIMER', 'MANUAL');

-- CreateEnum
CREATE TYPE "EventType" AS ENUM ('MEETING', 'DEADLINE', 'REMINDER', 'SPRINT', 'RETROSPECTIVE', 'TASK', 'PERSONAL');

-- CreateEnum
CREATE TYPE "CompanyRole" AS ENUM ('ADMIN', 'WORKER');

-- CreateEnum
CREATE TYPE "ActivityStatus" AS ENUM ('TODO', 'IN_PROGRESS', 'IN_TESTING', 'REVIEWED', 'DONE');

-- CreateEnum
CREATE TYPE "TestSignal" AS ENUM ('TESTING', 'NEEDS_ADJUSTMENT', 'REJECTED');

-- CreateEnum
CREATE TYPE "TestPlatform" AS ENUM ('WEB', 'IOS', 'ANDROID');

-- CreateEnum
CREATE TYPE "RecurrenceFrequency" AS ENUM ('ONCE', 'DAILY', 'WEEKLY', 'MONTHLY');

-- CreateEnum
CREATE TYPE "RecurrenceExceptionKind" AS ENUM ('SKIPPED', 'RESCHEDULED');

-- CreateEnum
CREATE TYPE "QuarterLabel" AS ENUM ('Q1', 'Q2', 'Q3', 'Q4');

-- CreateEnum
CREATE TYPE "VariableType" AS ENUM ('URL', 'TEXT', 'SECRET', 'DOCUMENT');

-- CreateEnum
CREATE TYPE "SpecStatus" AS ENUM ('DRAFT', 'REFINED', 'IMPLEMENTING', 'RESOLVED');

-- CreateEnum
CREATE TYPE "BugReportMessageRole" AS ENUM ('USER', 'ASSISTANT', 'SYSTEM');

-- CreateEnum
CREATE TYPE "NotificationEntityType" AS ENUM ('ACTIVITY', 'BUG_REPORT');

-- CreateEnum
CREATE TYPE "NotificationKind" AS ENUM ('OVERDUE', 'UNASSIGNED_IN_PROGRESS', 'NEW_BUG_REPORT');

-- CreateEnum
CREATE TYPE "RepositoryProvider" AS ENUM ('GITHUB');

-- CreateEnum
CREATE TYPE "RepositoryVisibility" AS ENUM ('TEAM', 'RESTRICTED');

-- CreateEnum
CREATE TYPE "RepositoryAccessLevel" AS ENUM ('READ', 'WRITE', 'ADMIN');

-- CreateEnum
CREATE TYPE "BugReportStatus" AS ENUM ('RECEIVED', 'PROCESSING', 'READY', 'FAILED');

-- CreateEnum
CREATE TYPE "RoadmapCategory" AS ENUM ('milestone', 'meeting', 'delivery', 'recording', 'note', 'risk', 'test');

-- CreateEnum
CREATE TYPE "RoadmapMilestoneType" AS ENUM ('MILESTONE', 'REVIEW');

-- CreateEnum
CREATE TYPE "EmbeddingEntityType" AS ENUM ('ACTIVITY', 'ROADMAP_MONTH', 'ROADMAP_ENTRY', 'EVENT', 'NOTE', 'BOARD', 'BUG_REPORT');

-- CreateEnum
CREATE TYPE "ShareResourceType" AS ENUM ('BOARD', 'ROADMAP_YEAR', 'NOTE');

-- CreateEnum
CREATE TYPE "CommentEntityType" AS ENUM ('ACTIVITY', 'BOARD', 'BUG_REPORT', 'ROADMAP_MONTH');

-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('CONFIRMED', 'CANCELED');

-- CreateEnum
CREATE TYPE "BookingActor" AS ENUM ('HOST', 'INVITEE');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "googleRefreshToken" TEXT,
    "googleSyncToken" TEXT,
    "googleEmail" TEXT,
    "discordUserId" TEXT,
    "discordUsername" TEXT,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserAvatar" (
    "userId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "storagePath" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserAvatar_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "Company" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "cnpj" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "discordWebhookUrl" TEXT,
    "notificationsEnabled" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Company_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserCompany" (
    "userId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "role" "CompanyRole" NOT NULL DEFAULT 'WORKER',
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserCompany_pkey" PRIMARY KEY ("userId","companyId")
);

-- CreateTable
CREATE TABLE "Quarter" (
    "id" TEXT NOT NULL,
    "label" "QuarterLabel" NOT NULL,
    "year" INTEGER NOT NULL,
    "companyId" TEXT NOT NULL,
    "report" TEXT,

    CONSTRAINT "Quarter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Month" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "quarterId" TEXT NOT NULL,

    CONSTRAINT "Month_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Activity" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "priorityNumber" INTEGER NOT NULL DEFAULT 0,
    "status" "ActivityStatus" NOT NULL DEFAULT 'TODO',
    "position" INTEGER NOT NULL DEFAULT 0,
    "dueDate" TIMESTAMP(3),
    "monthId" TEXT NOT NULL,
    "parentId" TEXT,
    "recurrenceId" TEXT,
    "occurrenceDate" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Activity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActivityTestSignal" (
    "activityId" TEXT NOT NULL,
    "signal" "TestSignal" NOT NULL,
    "setById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActivityTestSignal_pkey" PRIMARY KEY ("activityId")
);

-- CreateTable
CREATE TABLE "ActivityTestCheck" (
    "activityId" TEXT NOT NULL,
    "platform" "TestPlatform" NOT NULL,
    "checkedById" TEXT,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActivityTestCheck_pkey" PRIMARY KEY ("activityId","platform")
);

-- CreateTable
CREATE TABLE "Attachment" (
    "id" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "mimeType" TEXT,
    "size" INTEGER,
    "uploadedById" TEXT,
    "activityId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Attachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DriveFolder" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "companyId" TEXT,
    "ownerId" TEXT,
    "parentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DriveFolder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DriveFile" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "storagePath" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "companyId" TEXT,
    "ownerId" TEXT,
    "folderId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DriveFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DriveShareLink" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "fileId" TEXT NOT NULL,
    "createdById" TEXT,
    "revoked" BOOLEAN NOT NULL DEFAULT false,
    "expiresAt" TIMESTAMP(3),
    "downloadCount" INTEGER NOT NULL DEFAULT 0,
    "lastAccessAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DriveShareLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Tag" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "color" TEXT,
    "testPlatforms" "TestPlatform"[] DEFAULT ARRAY[]::"TestPlatform"[],
    "companyId" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Tag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActivityTag" (
    "activityId" TEXT NOT NULL,
    "tagId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActivityTag_pkey" PRIMARY KEY ("activityId","tagId")
);

-- CreateTable
CREATE TABLE "ActivityDoc" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL DEFAULT 0,
    "activityId" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ActivityDoc_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActivityResponsible" (
    "userId" TEXT NOT NULL,
    "activityId" TEXT NOT NULL,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActivityResponsible_pkey" PRIMARY KEY ("userId","activityId")
);

-- CreateTable
CREATE TABLE "ActivityRecurrence" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "priorityNumber" INTEGER NOT NULL DEFAULT 0,
    "initialStatus" "ActivityStatus" NOT NULL DEFAULT 'TODO',
    "frequency" "RecurrenceFrequency" NOT NULL,
    "interval" INTEGER NOT NULL DEFAULT 1,
    "weekdays" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "monthDay" INTEGER,
    "monthDayLast" BOOLEAN NOT NULL DEFAULT false,
    "skipWeekends" BOOLEAN NOT NULL DEFAULT false,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ActivityRecurrence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActivityRecurrenceResponsible" (
    "recurrenceId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActivityRecurrenceResponsible_pkey" PRIMARY KEY ("recurrenceId","userId")
);

-- CreateTable
CREATE TABLE "ActivityRecurrenceTag" (
    "recurrenceId" TEXT NOT NULL,
    "tagId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActivityRecurrenceTag_pkey" PRIMARY KEY ("recurrenceId","tagId")
);

-- CreateTable
CREATE TABLE "ActivityRecurrenceSubtask" (
    "id" TEXT NOT NULL,
    "recurrenceId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ActivityRecurrenceSubtask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActivityRecurrenceException" (
    "id" TEXT NOT NULL,
    "recurrenceId" TEXT NOT NULL,
    "occurrenceDate" DATE NOT NULL,
    "kind" "RecurrenceExceptionKind" NOT NULL,
    "newDate" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActivityRecurrenceException_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActivityLog" (
    "id" TEXT NOT NULL,
    "activityId" TEXT NOT NULL,
    "activityTitle" TEXT NOT NULL,
    "previousStatus" "ActivityStatus" NOT NULL,
    "newStatus" "ActivityStatus" NOT NULL,
    "changedById" TEXT NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActivityLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Ticket" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" "ActivityStatus" NOT NULL DEFAULT 'TODO',
    "companyId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Ticket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanyVariable" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "imageUrl" TEXT,
    "fields" JSONB NOT NULL,
    "companyId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanyVariable_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NoteFolder" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT,
    "userId" TEXT NOT NULL,
    "parentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NoteFolder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Note" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "folderId" TEXT,
    "companyId" TEXT,
    "tags" TEXT[],
    "isPinned" BOOLEAN NOT NULL DEFAULT false,
    "coverImage" TEXT,
    "noteColor" TEXT,
    "emoji" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Note_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NoteVersion" (
    "id" TEXT NOT NULL,
    "noteId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NoteVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NoteAccess" (
    "noteId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "level" "NoteAccessLevel" NOT NULL,
    "invitedById" TEXT NOT NULL,
    "grantedByLinkId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NoteAccess_pkey" PRIMARY KEY ("noteId","userId")
);

-- CreateTable
CREATE TABLE "Event" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "type" "EventType" NOT NULL DEFAULT 'MEETING',
    "recurrence" TEXT,
    "createdById" TEXT NOT NULL,
    "companyId" TEXT,
    "activityId" TEXT,
    "attendees" TEXT[],
    "googleEventId" TEXT,
    "meetLink" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TimeEntry" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "startedAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),
    "durationSec" INTEGER,
    "companyId" TEXT,
    "activityId" TEXT,
    "billable" BOOLEAN NOT NULL DEFAULT false,
    "autoStopped" BOOLEAN NOT NULL DEFAULT false,
    "lastActivityAt" TIMESTAMP(3),
    "lastSeenAt" TIMESTAMP(3),
    "closeReason" TEXT,
    "staleSince" TIMESTAMP(3),
    "autoStopWarnedAt" TIMESTAMP(3),
    "source" "TimeEntrySource" NOT NULL DEFAULT 'TIMER',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TimeEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PushSubscription" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "userAgent" TEXT,
    "failureCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PushSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BugReport" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "status" "BugReportStatus" NOT NULL DEFAULT 'RECEIVED',
    "videoUrl" TEXT,
    "videoFilename" TEXT,
    "videoMimetype" TEXT,
    "descriptionText" TEXT,
    "reporterName" TEXT,
    "reporterContact" TEXT,
    "rawTitle" TEXT,
    "extractedTitle" TEXT,
    "extractedDescription" TEXT,
    "reproSteps" JSONB,
    "severity" TEXT,
    "suggestedPriority" INTEGER,
    "transcript" TEXT,
    "activityId" TEXT,
    "specId" TEXT,
    "errorMessage" TEXT,
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BugReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Spec" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "status" "SpecStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Spec_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BugReportMessage" (
    "id" TEXT NOT NULL,
    "bugReportId" TEXT NOT NULL,
    "role" "BugReportMessageRole" NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BugReportMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationLog" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "entityType" "NotificationEntityType" NOT NULL,
    "entityId" TEXT NOT NULL,
    "kind" "NotificationKind" NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotificationLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Repository" (
    "id" TEXT NOT NULL,
    "companyId" TEXT,
    "connectionId" TEXT,
    "provider" "RepositoryProvider" NOT NULL DEFAULT 'GITHUB',
    "owner" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "defaultBranch" TEXT NOT NULL DEFAULT 'main',
    "encryptedToken" TEXT,
    "visibility" "RepositoryVisibility" NOT NULL DEFAULT 'TEAM',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Repository_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RepositoryAccess" (
    "id" TEXT NOT NULL,
    "repositoryId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "level" "RepositoryAccessLevel" NOT NULL DEFAULT 'READ',
    "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RepositoryAccess_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GithubConnection" (
    "id" TEXT NOT NULL,
    "ownerLogin" TEXT NOT NULL,
    "encryptedToken" TEXT NOT NULL,
    "addedById" TEXT NOT NULL,
    "lastSyncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GithubConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RoadmapMonth" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "main" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RoadmapMonth_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RoadmapFocus" (
    "id" TEXT NOT NULL,
    "monthId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RoadmapFocus_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RoadmapPhoto" (
    "id" TEXT NOT NULL,
    "monthId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RoadmapPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RoadmapEntry" (
    "id" TEXT NOT NULL,
    "monthId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "category" "RoadmapCategory" NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RoadmapEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RoadmapMilestone" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "quarterId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "date" TEXT NOT NULL,
    "testStart" TEXT,
    "type" "RoadmapMilestoneType" NOT NULL DEFAULT 'MILESTONE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RoadmapMilestone_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Embedding" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "entityType" "EmbeddingEntityType" NOT NULL,
    "entityId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "vector" DOUBLE PRECISION[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Embedding_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShareLink" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "resourceType" "ShareResourceType" NOT NULL,
    "resourceId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "accessLevel" "NoteAccessLevel" NOT NULL DEFAULT 'VIEW',
    "revoked" BOOLEAN NOT NULL DEFAULT false,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShareLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "link" TEXT,
    "read" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Comment" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "entityType" "CommentEntityType" NOT NULL,
    "entityId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "mentions" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "parentId" TEXT,
    "editedAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),
    "attachmentIds" TEXT[],

    CONSTRAINT "Comment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommentRead" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "entityType" "CommentEntityType" NOT NULL,
    "entityId" TEXT NOT NULL,
    "lastReadAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CommentRead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommentReaction" (
    "id" TEXT NOT NULL,
    "commentId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "emoji" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommentReaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeedEvent" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "verb" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FeedEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Board" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT 'Sem título',
    "createdById" TEXT NOT NULL,
    "ydocState" BYTEA,
    "thumbnailUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Board_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QrCode" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "companyId" TEXT,
    "folderId" TEXT,
    "label" TEXT NOT NULL DEFAULT '',
    "targetUrl" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "scanCount" INTEGER NOT NULL DEFAULT 0,
    "style" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QrCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QrScan" (
    "id" TEXT NOT NULL,
    "qrCodeId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip" TEXT,
    "userAgent" TEXT,
    "referer" TEXT,

    CONSTRAINT "QrScan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QrFolder" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "companyId" TEXT,
    "ownerId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QrFolder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanyApiToken" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "tokenPrefix" TEXT NOT NULL,
    "scope" TEXT,
    "defaultFolderId" TEXT,
    "createdById" TEXT NOT NULL,
    "lastUsedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CompanyApiToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OcrTemplate" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "storagePath" TEXT NOT NULL,
    "fields" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OcrTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OcrWebhook" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OcrWebhook_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OcrDocument" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "templateVersion" INTEGER NOT NULL,
    "fileName" TEXT NOT NULL,
    "storagePath" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "signatureValid" BOOLEAN NOT NULL,
    "signatureType" TEXT,
    "signedBy" TEXT,
    "signedAt" TIMESTAMP(3),
    "dados" JSONB NOT NULL,
    "model" TEXT NOT NULL,
    "tokensIn" INTEGER NOT NULL,
    "tokensOut" INTEGER NOT NULL,
    "ms" INTEGER NOT NULL,
    "webhookStatus" TEXT NOT NULL DEFAULT 'NONE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "mode" TEXT NOT NULL DEFAULT 'vision',
    "visionReason" TEXT,
    "pages" INTEGER,
    "pagesAnalyzed" INTEGER[],
    "retrieval" BOOLEAN NOT NULL DEFAULT false,
    "cacheHit" BOOLEAN NOT NULL DEFAULT false,
    "attempts" INTEGER NOT NULL DEFAULT 1,
    "schemaVersion" INTEGER NOT NULL DEFAULT 0,
    "costUsd" DECIMAL(12,6),
    "sourceMap" JSONB,
    "missingFields" TEXT[],
    "enrichment" TEXT NOT NULL DEFAULT 'nao_aplicavel',

    CONSTRAINT "OcrDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CnpjLookup" (
    "cnpj" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CnpjLookup_pkey" PRIMARY KEY ("cnpj")
);

-- CreateTable
CREATE TABLE "TimeBalanceAdjustment" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "seconds" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TimeBalanceAdjustment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkSchedule" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "validFrom" TIMESTAMP(3) NOT NULL,
    "monSec" INTEGER NOT NULL DEFAULT 28800,
    "tueSec" INTEGER NOT NULL DEFAULT 28800,
    "wedSec" INTEGER NOT NULL DEFAULT 28800,
    "thuSec" INTEGER NOT NULL DEFAULT 28800,
    "friSec" INTEGER NOT NULL DEFAULT 28800,
    "satSec" INTEGER NOT NULL DEFAULT 0,
    "sunSec" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkSchedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShortLink" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "companyId" TEXT,
    "label" TEXT NOT NULL DEFAULT '',
    "targetUrl" TEXT NOT NULL,
    "utmSource" TEXT,
    "utmMedium" TEXT,
    "utmCampaign" TEXT,
    "utmTerm" TEXT,
    "utmContent" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "clickCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShortLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShortLinkClick" (
    "id" TEXT NOT NULL,
    "shortLinkId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip" TEXT,
    "userAgent" TEXT,
    "referer" TEXT,

    CONSTRAINT "ShortLinkClick_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeployIntegration" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "tokenPrefix" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "allowedSources" JSONB NOT NULL DEFAULT '[]',
    "notifyUserIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "notifyOnStarted" BOOLEAN NOT NULL DEFAULT false,
    "notifyDiscord" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT NOT NULL,
    "tokenRotatedAt" TIMESTAMP(3),
    "lastEventAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DeployIntegration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeployWebhookDelivery" (
    "id" TEXT NOT NULL,
    "integrationId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "outcome" TEXT NOT NULL,
    "httpStatus" INTEGER NOT NULL,
    "reason" TEXT,
    "eventKey" TEXT,
    "status" TEXT,
    "rawStatus" TEXT,
    "sourceId" TEXT,
    "sourceLabel" TEXT,
    "branch" TEXT,
    "jobId" TEXT,
    "duplicateCount" INTEGER NOT NULL DEFAULT 0,
    "lastDuplicateAt" TIMESTAMP(3),
    "dispatchError" TEXT,
    "payload" JSONB,

    CONSTRAINT "DeployWebhookDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanyGroup" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "marketingEnabled" BOOLEAN NOT NULL DEFAULT true,
    "settings" JSONB NOT NULL DEFAULT '{}',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanyGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanyGroupCompany" (
    "groupId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "marketingEnabled" BOOLEAN NOT NULL DEFAULT true,
    "color" TEXT,
    "addedById" TEXT,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CompanyGroupCompany_pkey" PRIMARY KEY ("groupId","companyId")
);

-- CreateTable
CREATE TABLE "CompanyGroupMember" (
    "groupId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "brandIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "title" TEXT,
    "invitedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanyGroupMember_pkey" PRIMARY KEY ("groupId","userId")
);

-- CreateTable
CREATE TABLE "MarketingCard" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'POST',
    "title" TEXT NOT NULL,
    "briefing" TEXT,
    "status" TEXT NOT NULL DEFAULT 'IDEA',
    "networks" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "captions" JSONB NOT NULL DEFAULT '{}',
    "hashtags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "dueAt" TIMESTAMP(3),
    "publishAt" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3),
    "publishedUrl" TEXT,
    "assigneeId" TEXT,
    "createdById" TEXT,
    "currentVersionId" TEXT,
    "approvedVersionId" TEXT,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "campaignId" TEXT,
    "ideaId" TEXT,
    "printSpecs" JSONB,
    "position" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,

    CONSTRAINT "MarketingCard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketingCardVersion" (
    "id" TEXT NOT NULL,
    "cardId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "note" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketingCardVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketingAsset" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "companyId" TEXT,
    "cardId" TEXT,
    "versionId" TEXT,
    "activationId" TEXT,
    "expenseId" TEXT,
    "quoteId" TEXT,
    "name" TEXT NOT NULL,
    "storagePath" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" TEXT,
    "width" INTEGER,
    "height" INTEGER,
    "durationSec" DOUBLE PRECISION,
    "colorSpace" TEXT,
    "previewPath" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "uploadedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketingAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketingComment" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "cardId" TEXT NOT NULL,
    "versionId" TEXT,
    "assetId" TEXT,
    "authorId" TEXT,
    "kind" TEXT NOT NULL DEFAULT 'COMMENT',
    "body" TEXT NOT NULL,
    "mentions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "anchorX" DOUBLE PRECISION,
    "anchorY" DOUBLE PRECISION,
    "anchorTime" DOUBLE PRECISION,
    "resolvedAt" TIMESTAMP(3),
    "resolvedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketingComment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketingChecklistItem" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "cardId" TEXT,
    "activationId" TEXT,
    "commentId" TEXT,
    "kind" TEXT NOT NULL DEFAULT 'TASK',
    "text" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "doneAt" TIMESTAMP(3),
    "doneById" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketingChecklistItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketingLink" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "companyId" TEXT,
    "title" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'Outros',
    "username" TEXT,
    "secretCipher" TEXT,
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,

    CONSTRAINT "MarketingLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketingLinkFavorite" (
    "linkId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketingLinkFavorite_pkey" PRIMARY KEY ("linkId","userId")
);

-- CreateTable
CREATE TABLE "MarketingLog" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "companyId" TEXT,
    "actorId" TEXT,
    "verb" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketingLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketingUtm" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "shortLinkId" TEXT NOT NULL,
    "qrCodeId" TEXT,
    "campaignId" TEXT,
    "cardId" TEXT,
    "partnerId" TEXT,
    "activationId" TEXT,
    "placement" TEXT NOT NULL DEFAULT '',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,

    CONSTRAINT "MarketingUtm_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketingIdea" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "companyId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "referenceUrl" TEXT,
    "network" TEXT,
    "kind" TEXT NOT NULL DEFAULT 'IDEA',
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "convertedCardId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,

    CONSTRAINT "MarketingIdea_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketingIdeaLike" (
    "ideaId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketingIdeaLike_pkey" PRIMARY KEY ("ideaId","userId")
);

-- CreateTable
CREATE TABLE "MarketingCampaign" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "objective" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "startDate" TEXT,
    "endDate" TEXT,
    "budgetCents" INTEGER,
    "dailyBudgetCents" INTEGER,
    "audience" TEXT,
    "channels" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "results" JSONB NOT NULL DEFAULT '{}',
    "learnings" TEXT,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,

    CONSTRAINT "MarketingCampaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketingExpense" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "category" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PAID',
    "paymentMethod" TEXT,
    "supplier" TEXT,
    "partnerId" TEXT,
    "campaignId" TEXT,
    "activationId" TEXT,
    "cardId" TEXT,
    "recurringId" TEXT,
    "invoiceNumber" TEXT,
    "noInvoiceNeeded" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "sourceKey" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,

    CONSTRAINT "MarketingExpense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketingRecurringExpense" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "category" TEXT NOT NULL,
    "supplier" TEXT,
    "dayOfMonth" INTEGER NOT NULL,
    "startMonth" TEXT NOT NULL,
    "endMonth" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,

    CONSTRAINT "MarketingRecurringExpense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketingBudget" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT '',
    "amountCents" INTEGER NOT NULL,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketingBudget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketingActivation" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'EVENT',
    "title" TEXT NOT NULL,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3),
    "location" TEXT,
    "partnerId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PLANNED',
    "notes" TEXT,
    "results" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,

    CONSTRAINT "MarketingActivation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketingPartner" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "companyId" TEXT,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'OTHER',
    "contactName" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "instagram" TEXT,
    "city" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PROSPECT',
    "lastContactAt" TIMESTAMP(3),
    "nextStep" TEXT,
    "nextStepAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,

    CONSTRAINT "MarketingPartner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketingPartnerContact" (
    "id" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "channel" TEXT NOT NULL DEFAULT 'OTHER',
    "note" TEXT NOT NULL,
    "byId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketingPartnerContact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketingQuote" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "companyId" TEXT,
    "partnerId" TEXT,
    "supplierName" TEXT,
    "cardId" TEXT,
    "activationId" TEXT,
    "description" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "validUntil" TEXT,
    "status" TEXT NOT NULL DEFAULT 'RECEIVED',
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,

    CONSTRAINT "MarketingQuote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketingLibraryFolder" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "companyId" TEXT,
    "parentId" TEXT,
    "name" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,

    CONSTRAINT "MarketingLibraryFolder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketingLibraryItem" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "companyId" TEXT,
    "folderId" TEXT,
    "assetId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "note" TEXT,
    "starred" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,

    CONSTRAINT "MarketingLibraryItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketingLibraryUsage" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "cardId" TEXT NOT NULL,
    "versionId" TEXT,
    "usedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketingLibraryUsage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketingCardTask" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "cardId" TEXT NOT NULL,
    "activityId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "linkedById" TEXT,
    "lastSyncStatus" TEXT,
    "lastSyncAt" TIMESTAMP(3),
    "lastSyncError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketingCardTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketingSocialAccount" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "network" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "username" TEXT,
    "avatarUrl" TEXT,
    "accessTokenEnc" TEXT NOT NULL,
    "refreshTokenEnc" TEXT,
    "expiresAt" TIMESTAMP(3),
    "scopes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "lastError" TEXT,
    "lastCheckedAt" TIMESTAMP(3),
    "meta" JSONB NOT NULL DEFAULT '{}',
    "connectedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketingSocialAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketingPublication" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "cardId" TEXT NOT NULL,
    "network" TEXT NOT NULL,
    "accountId" TEXT,
    "mode" TEXT NOT NULL DEFAULT 'AUTO',
    "placement" TEXT,
    "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "versionId" TEXT NOT NULL,
    "caption" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3),
    "lockedAt" TIMESTAMP(3),
    "externalId" TEXT,
    "permalink" TEXT,
    "publishedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketingPublication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketingPostMetric" (
    "id" TEXT NOT NULL,
    "publicationId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "impressions" INTEGER,
    "reach" INTEGER,
    "views" INTEGER,
    "likes" INTEGER,
    "comments" INTEGER,
    "shares" INTEGER,
    "saves" INTEGER,
    "clicks" INTEGER,
    "raw" JSONB NOT NULL DEFAULT '{}',
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketingPostMetric_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketingCampaignAdLink" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "externalCampaignId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "linkedById" TEXT,
    "lastSyncAt" TIMESTAMP(3),
    "lastSyncError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketingCampaignAdLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketingAdMetricDay" (
    "id" TEXT NOT NULL,
    "adLinkId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "spendCents" INTEGER NOT NULL DEFAULT 0,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "reach" INTEGER,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "results" INTEGER,
    "resultType" TEXT,
    "raw" JSONB NOT NULL DEFAULT '{}',
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketingAdMetricDay_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketingAppToken" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "lastUsedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketingAppToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketingAppMetricDay" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "metric" TEXT NOT NULL,
    "dimension" TEXT NOT NULL DEFAULT '',
    "value" INTEGER,
    "payloadVersion" INTEGER NOT NULL DEFAULT 1,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketingAppMetricDay_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketingNotifyPref" (
    "groupId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "push" BOOLEAN NOT NULL DEFAULT true,
    "email" TEXT NOT NULL DEFAULT 'DAILY',
    "muted" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "lastDigestAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketingNotifyPref_pkey" PRIMARY KEY ("groupId","userId")
);

-- CreateTable
CREATE TABLE "MarketingCadenceGoal" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "network" TEXT NOT NULL,
    "perWeek" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "lastAlertWeek" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketingCadenceGoal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookingPage" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
    "displayName" TEXT,
    "headline" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "weeklyHours" JSONB NOT NULL,
    "dateOverrides" JSONB NOT NULL DEFAULT '[]',
    "dailyLimit" INTEGER,
    "busyCalendarIds" JSONB NOT NULL DEFAULT '[]',
    "sharedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BookingPage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookingEventType" (
    "id" TEXT NOT NULL,
    "pageId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "durationMin" INTEGER NOT NULL,
    "slotStepMin" INTEGER NOT NULL DEFAULT 30,
    "bufferBeforeMin" INTEGER NOT NULL DEFAULT 0,
    "bufferAfterMin" INTEGER NOT NULL DEFAULT 0,
    "minNoticeMin" INTEGER NOT NULL DEFAULT 240,
    "maxDaysAhead" INTEGER NOT NULL DEFAULT 60,
    "dailyLimit" INTEGER,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL DEFAULT 0,
    "archivedAt" TIMESTAMP(3),
    "durationOptions" JSONB NOT NULL DEFAULT '[]',
    "locationKind" TEXT NOT NULL DEFAULT 'google_meet',
    "locationValue" TEXT,
    "questions" JSONB NOT NULL DEFAULT '[]',
    "maxGuests" INTEGER NOT NULL DEFAULT 0,
    "reminderOffsets" JSONB NOT NULL DEFAULT '[1440,60]',
    "redirectUrl" TEXT,
    "redirectPassParams" BOOLEAN NOT NULL DEFAULT false,
    "secret" BOOLEAN NOT NULL DEFAULT false,
    "color" TEXT,
    "inviteeCutoffMin" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BookingEventType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Booking" (
    "id" TEXT NOT NULL,
    "eventTypeId" TEXT NOT NULL,
    "hostId" TEXT NOT NULL,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "status" "BookingStatus" NOT NULL DEFAULT 'CONFIRMED',
    "inviteeName" TEXT NOT NULL,
    "inviteeEmail" TEXT NOT NULL,
    "inviteeTimezone" TEXT NOT NULL,
    "notes" TEXT,
    "manageToken" TEXT NOT NULL,
    "googleEventId" TEXT,
    "meetLink" TEXT,
    "eventId" TEXT,
    "rescheduleCount" INTEGER NOT NULL DEFAULT 0,
    "canceledAt" TIMESTAMP(3),
    "canceledBy" "BookingActor",
    "cancelReason" TEXT,
    "answers" JSONB NOT NULL DEFAULT '[]',
    "guests" JSONB NOT NULL DEFAULT '[]',
    "locationKind" TEXT,
    "location" TEXT,
    "scheduledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "noShowAt" TIMESTAMP(3),
    "googleCancelPending" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Booking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookingSingleUseLink" (
    "id" TEXT NOT NULL,
    "eventTypeId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "label" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "bookingId" TEXT,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BookingSingleUseLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookingReminder" (
    "bookingId" TEXT NOT NULL,
    "offsetMin" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'sent',
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BookingReminder_pkey" PRIMARY KEY ("bookingId","offsetMin")
);

-- CreateTable
CREATE TABLE "TeamMeeting" (
    "id" TEXT NOT NULL,
    "organizerId" TEXT NOT NULL,
    "participantIds" TEXT[],
    "title" TEXT NOT NULL,
    "description" TEXT,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "timezone" TEXT NOT NULL,
    "companyId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'confirmed',
    "googleEventId" TEXT,
    "meetLink" TEXT,
    "eventId" TEXT,
    "canceledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TeamMeeting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserPreference" (
    "userId" TEXT NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}',
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserPreference_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "FinanceMember" (
    "companyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT,
    "sendsInvoice" BOOLEAN NOT NULL DEFAULT false,
    "invoiceDueDay" INTEGER,
    "expectedAmountCents" INTEGER,
    "addedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinanceMember_pkey" PRIMARY KEY ("companyId","userId")
);

-- CreateTable
CREATE TABLE "FinanceSettings" (
    "companyId" TEXT NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}',
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceSettings_pkey" PRIMARY KEY ("companyId")
);

-- CreateTable
CREATE TABLE "FinanceEntry" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'EXPENSE',
    "date" TEXT NOT NULL,
    "dueDate" TEXT,
    "description" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "category" TEXT NOT NULL,
    "costCenter" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PAID',
    "paidAt" TEXT,
    "paymentMethod" TEXT,
    "counterparty" TEXT,
    "documentNumber" TEXT,
    "notes" TEXT,
    "recurringId" TEXT,
    "fiscalNoteId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,
    "marketingGroupId" TEXT,
    "campaignId" TEXT,
    "activationId" TEXT,
    "cardId" TEXT,
    "partnerId" TEXT,
    "noInvoiceNeeded" BOOLEAN NOT NULL DEFAULT false,
    "sourceKey" TEXT,

    CONSTRAINT "FinanceEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceRecurring" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'EXPENSE',
    "description" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "category" TEXT NOT NULL,
    "costCenter" TEXT,
    "counterparty" TEXT,
    "paymentMethod" TEXT,
    "dayOfMonth" INTEGER NOT NULL,
    "startMonth" TEXT NOT NULL,
    "endMonth" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,
    "marketingGroupId" TEXT,

    CONSTRAINT "FinanceRecurring_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceBudget" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT '',
    "amountCents" INTEGER NOT NULL,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinanceBudget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FiscalNote" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "competence" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "number" TEXT,
    "issueDate" TEXT,
    "description" TEXT,
    "notes" TEXT,
    "financeNotes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'SENT',
    "rejectReason" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "paidAt" TEXT,
    "paidById" TEXT,
    "dueDate" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "issuerDoc" TEXT,
    "takerDoc" TEXT,
    "verificationCode" TEXT,
    "extracted" JSONB,
    "checks" JSONB NOT NULL DEFAULT '[]',

    CONSTRAINT "FiscalNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceFile" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "fiscalNoteId" TEXT,
    "entryId" TEXT,
    "name" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "storagePath" TEXT NOT NULL,
    "sha256" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "FinanceFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceLog" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "actorId" TEXT,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "verb" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "data" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceReminder" (
    "companyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceReminder_pkey" PRIMARY KEY ("companyId","userId","key")
);

-- CreateTable
CREATE TABLE "FinancePaymentProfile" (
    "userId" TEXT NOT NULL,
    "pixKeyType" TEXT,
    "pixKeyEnc" TEXT,
    "holderName" TEXT,
    "holderDocEnc" TEXT,
    "bankName" TEXT,
    "bankAccountEnc" TEXT,
    "city" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinancePaymentProfile_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Company_cnpj_key" ON "Company"("cnpj");

-- CreateIndex
CREATE INDEX "Quarter_companyId_year_idx" ON "Quarter"("companyId", "year");

-- CreateIndex
CREATE UNIQUE INDEX "Quarter_companyId_year_label_key" ON "Quarter"("companyId", "year", "label");

-- CreateIndex
CREATE UNIQUE INDEX "Month_quarterId_number_key" ON "Month"("quarterId", "number");

-- CreateIndex
CREATE INDEX "Activity_monthId_status_position_idx" ON "Activity"("monthId", "status", "position");

-- CreateIndex
CREATE UNIQUE INDEX "Activity_recurrenceId_occurrenceDate_key" ON "Activity"("recurrenceId", "occurrenceDate");

-- CreateIndex
CREATE INDEX "Attachment_activityId_idx" ON "Attachment"("activityId");

-- CreateIndex
CREATE INDEX "DriveFolder_companyId_idx" ON "DriveFolder"("companyId");

-- CreateIndex
CREATE INDEX "DriveFolder_ownerId_idx" ON "DriveFolder"("ownerId");

-- CreateIndex
CREATE INDEX "DriveFolder_parentId_idx" ON "DriveFolder"("parentId");

-- CreateIndex
CREATE INDEX "DriveFile_companyId_folderId_idx" ON "DriveFile"("companyId", "folderId");

-- CreateIndex
CREATE INDEX "DriveFile_ownerId_idx" ON "DriveFile"("ownerId");

-- CreateIndex
CREATE INDEX "DriveFile_folderId_idx" ON "DriveFile"("folderId");

-- CreateIndex
CREATE UNIQUE INDEX "DriveShareLink_token_key" ON "DriveShareLink"("token");

-- CreateIndex
CREATE INDEX "DriveShareLink_fileId_idx" ON "DriveShareLink"("fileId");

-- CreateIndex
CREATE INDEX "DriveShareLink_token_idx" ON "DriveShareLink"("token");

-- CreateIndex
CREATE INDEX "Tag_companyId_idx" ON "Tag"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "Tag_companyId_slug_key" ON "Tag"("companyId", "slug");

-- CreateIndex
CREATE INDEX "ActivityTag_tagId_idx" ON "ActivityTag"("tagId");

-- CreateIndex
CREATE INDEX "ActivityDoc_activityId_position_idx" ON "ActivityDoc"("activityId", "position");

-- CreateIndex
CREATE INDEX "ActivityRecurrence_companyId_active_idx" ON "ActivityRecurrence"("companyId", "active");

-- CreateIndex
CREATE INDEX "ActivityRecurrenceResponsible_userId_idx" ON "ActivityRecurrenceResponsible"("userId");

-- CreateIndex
CREATE INDEX "ActivityRecurrenceTag_tagId_idx" ON "ActivityRecurrenceTag"("tagId");

-- CreateIndex
CREATE INDEX "ActivityRecurrenceSubtask_recurrenceId_position_idx" ON "ActivityRecurrenceSubtask"("recurrenceId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "ActivityRecurrenceException_recurrenceId_occurrenceDate_key" ON "ActivityRecurrenceException"("recurrenceId", "occurrenceDate");

-- CreateIndex
CREATE UNIQUE INDEX "CompanyVariable_companyId_name_key" ON "CompanyVariable"("companyId", "name");

-- CreateIndex
CREATE INDEX "Note_createdById_idx" ON "Note"("createdById");

-- CreateIndex
CREATE INDEX "Note_folderId_idx" ON "Note"("folderId");

-- CreateIndex
CREATE INDEX "Note_companyId_idx" ON "Note"("companyId");

-- CreateIndex
CREATE INDEX "Note_deletedAt_idx" ON "Note"("deletedAt");

-- CreateIndex
CREATE INDEX "NoteVersion_noteId_createdAt_idx" ON "NoteVersion"("noteId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "NoteAccess_userId_idx" ON "NoteAccess"("userId");

-- CreateIndex
CREATE INDEX "NoteAccess_grantedByLinkId_idx" ON "NoteAccess"("grantedByLinkId");

-- CreateIndex
CREATE INDEX "Event_createdById_startDate_idx" ON "Event"("createdById", "startDate");

-- CreateIndex
CREATE INDEX "Event_companyId_startDate_idx" ON "Event"("companyId", "startDate");

-- CreateIndex
CREATE INDEX "TimeEntry_userId_startedAt_idx" ON "TimeEntry"("userId", "startedAt");

-- CreateIndex
CREATE INDEX "TimeEntry_companyId_startedAt_idx" ON "TimeEntry"("companyId", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint");

-- CreateIndex
CREATE INDEX "PushSubscription_userId_idx" ON "PushSubscription"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "BugReport_activityId_key" ON "BugReport"("activityId");

-- CreateIndex
CREATE UNIQUE INDEX "BugReport_specId_key" ON "BugReport"("specId");

-- CreateIndex
CREATE INDEX "BugReportMessage_bugReportId_createdAt_idx" ON "BugReportMessage"("bugReportId", "createdAt");

-- CreateIndex
CREATE INDEX "NotificationLog_companyId_entityType_entityId_kind_idx" ON "NotificationLog"("companyId", "entityType", "entityId", "kind");

-- CreateIndex
CREATE INDEX "NotificationLog_sentAt_idx" ON "NotificationLog"("sentAt");

-- CreateIndex
CREATE INDEX "Repository_companyId_idx" ON "Repository"("companyId");

-- CreateIndex
CREATE INDEX "Repository_connectionId_idx" ON "Repository"("connectionId");

-- CreateIndex
CREATE UNIQUE INDEX "Repository_provider_owner_name_key" ON "Repository"("provider", "owner", "name");

-- CreateIndex
CREATE INDEX "RepositoryAccess_userId_idx" ON "RepositoryAccess"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "RepositoryAccess_repositoryId_userId_key" ON "RepositoryAccess"("repositoryId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "GithubConnection_ownerLogin_key" ON "GithubConnection"("ownerLogin");

-- CreateIndex
CREATE INDEX "RoadmapMonth_companyId_idx" ON "RoadmapMonth"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "RoadmapMonth_companyId_key_key" ON "RoadmapMonth"("companyId", "key");

-- CreateIndex
CREATE INDEX "RoadmapFocus_monthId_idx" ON "RoadmapFocus"("monthId");

-- CreateIndex
CREATE INDEX "RoadmapPhoto_monthId_idx" ON "RoadmapPhoto"("monthId");

-- CreateIndex
CREATE INDEX "RoadmapEntry_monthId_idx" ON "RoadmapEntry"("monthId");

-- CreateIndex
CREATE INDEX "RoadmapMilestone_companyId_idx" ON "RoadmapMilestone"("companyId");

-- CreateIndex
CREATE INDEX "RoadmapMilestone_quarterId_idx" ON "RoadmapMilestone"("quarterId");

-- CreateIndex
CREATE INDEX "Embedding_companyId_idx" ON "Embedding"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "Embedding_companyId_entityType_entityId_key" ON "Embedding"("companyId", "entityType", "entityId");

-- CreateIndex
CREATE UNIQUE INDEX "ShareLink_token_key" ON "ShareLink"("token");

-- CreateIndex
CREATE INDEX "ShareLink_companyId_idx" ON "ShareLink"("companyId");

-- CreateIndex
CREATE INDEX "ShareLink_token_idx" ON "ShareLink"("token");

-- CreateIndex
CREATE INDEX "Notification_userId_read_idx" ON "Notification"("userId", "read");

-- CreateIndex
CREATE INDEX "Notification_companyId_idx" ON "Notification"("companyId");

-- CreateIndex
CREATE INDEX "Comment_companyId_entityType_entityId_idx" ON "Comment"("companyId", "entityType", "entityId");

-- CreateIndex
CREATE INDEX "Comment_parentId_idx" ON "Comment"("parentId");

-- CreateIndex
CREATE INDEX "CommentRead_userId_companyId_entityType_idx" ON "CommentRead"("userId", "companyId", "entityType");

-- CreateIndex
CREATE UNIQUE INDEX "CommentRead_userId_entityType_entityId_key" ON "CommentRead"("userId", "entityType", "entityId");

-- CreateIndex
CREATE INDEX "CommentReaction_commentId_idx" ON "CommentReaction"("commentId");

-- CreateIndex
CREATE UNIQUE INDEX "CommentReaction_commentId_userId_emoji_key" ON "CommentReaction"("commentId", "userId", "emoji");

-- CreateIndex
CREATE INDEX "FeedEvent_companyId_createdAt_idx" ON "FeedEvent"("companyId", "createdAt");

-- CreateIndex
CREATE INDEX "Board_companyId_idx" ON "Board"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "QrCode_code_key" ON "QrCode"("code");

-- CreateIndex
CREATE INDEX "QrCode_ownerId_createdAt_idx" ON "QrCode"("ownerId", "createdAt");

-- CreateIndex
CREATE INDEX "QrCode_companyId_folderId_idx" ON "QrCode"("companyId", "folderId");

-- CreateIndex
CREATE INDEX "QrCode_folderId_idx" ON "QrCode"("folderId");

-- CreateIndex
CREATE INDEX "QrCode_code_idx" ON "QrCode"("code");

-- CreateIndex
CREATE INDEX "QrScan_qrCodeId_at_idx" ON "QrScan"("qrCodeId", "at");

-- CreateIndex
CREATE INDEX "QrFolder_companyId_idx" ON "QrFolder"("companyId");

-- CreateIndex
CREATE INDEX "QrFolder_ownerId_idx" ON "QrFolder"("ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "CompanyApiToken_tokenHash_key" ON "CompanyApiToken"("tokenHash");

-- CreateIndex
CREATE INDEX "CompanyApiToken_companyId_idx" ON "CompanyApiToken"("companyId");

-- CreateIndex
CREATE INDEX "CompanyApiToken_tokenHash_idx" ON "CompanyApiToken"("tokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "OcrTemplate_companyId_key" ON "OcrTemplate"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "OcrWebhook_companyId_key" ON "OcrWebhook"("companyId");

-- CreateIndex
CREATE INDEX "OcrDocument_companyId_createdAt_idx" ON "OcrDocument"("companyId", "createdAt");

-- CreateIndex
CREATE INDEX "OcrDocument_companyId_sha256_schemaVersion_idx" ON "OcrDocument"("companyId", "sha256", "schemaVersion");

-- CreateIndex
CREATE INDEX "CnpjLookup_fetchedAt_idx" ON "CnpjLookup"("fetchedAt");

-- CreateIndex
CREATE INDEX "TimeBalanceAdjustment_userId_day_idx" ON "TimeBalanceAdjustment"("userId", "day");

-- CreateIndex
CREATE INDEX "TimeBalanceAdjustment_companyId_day_idx" ON "TimeBalanceAdjustment"("companyId", "day");

-- CreateIndex
CREATE INDEX "WorkSchedule_userId_validFrom_idx" ON "WorkSchedule"("userId", "validFrom");

-- CreateIndex
CREATE UNIQUE INDEX "WorkSchedule_userId_validFrom_key" ON "WorkSchedule"("userId", "validFrom");

-- CreateIndex
CREATE UNIQUE INDEX "ShortLink_code_key" ON "ShortLink"("code");

-- CreateIndex
CREATE INDEX "ShortLink_ownerId_createdAt_idx" ON "ShortLink"("ownerId", "createdAt");

-- CreateIndex
CREATE INDEX "ShortLink_companyId_createdAt_idx" ON "ShortLink"("companyId", "createdAt");

-- CreateIndex
CREATE INDEX "ShortLink_code_idx" ON "ShortLink"("code");

-- CreateIndex
CREATE INDEX "ShortLinkClick_shortLinkId_at_idx" ON "ShortLinkClick"("shortLinkId", "at");

-- CreateIndex
CREATE UNIQUE INDEX "DeployIntegration_tokenHash_key" ON "DeployIntegration"("tokenHash");

-- CreateIndex
CREATE INDEX "DeployIntegration_companyId_idx" ON "DeployIntegration"("companyId");

-- CreateIndex
CREATE INDEX "DeployWebhookDelivery_integrationId_receivedAt_idx" ON "DeployWebhookDelivery"("integrationId", "receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "DeployWebhookDelivery_integrationId_eventKey_key" ON "DeployWebhookDelivery"("integrationId", "eventKey");

-- CreateIndex
CREATE UNIQUE INDEX "CompanyGroupCompany_companyId_key" ON "CompanyGroupCompany"("companyId");

-- CreateIndex
CREATE INDEX "CompanyGroupMember_userId_idx" ON "CompanyGroupMember"("userId");

-- CreateIndex
CREATE INDEX "MarketingCard_groupId_status_idx" ON "MarketingCard"("groupId", "status");

-- CreateIndex
CREATE INDEX "MarketingCard_groupId_publishAt_idx" ON "MarketingCard"("groupId", "publishAt");

-- CreateIndex
CREATE INDEX "MarketingCard_groupId_companyId_idx" ON "MarketingCard"("groupId", "companyId");

-- CreateIndex
CREATE INDEX "MarketingCard_campaignId_idx" ON "MarketingCard"("campaignId");

-- CreateIndex
CREATE INDEX "MarketingCard_groupId_deletedAt_idx" ON "MarketingCard"("groupId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingCardVersion_cardId_number_key" ON "MarketingCardVersion"("cardId", "number");

-- CreateIndex
CREATE INDEX "MarketingAsset_groupId_idx" ON "MarketingAsset"("groupId");

-- CreateIndex
CREATE INDEX "MarketingAsset_cardId_idx" ON "MarketingAsset"("cardId");

-- CreateIndex
CREATE INDEX "MarketingAsset_versionId_idx" ON "MarketingAsset"("versionId");

-- CreateIndex
CREATE INDEX "MarketingAsset_activationId_idx" ON "MarketingAsset"("activationId");

-- CreateIndex
CREATE INDEX "MarketingAsset_expenseId_idx" ON "MarketingAsset"("expenseId");

-- CreateIndex
CREATE INDEX "MarketingAsset_quoteId_idx" ON "MarketingAsset"("quoteId");

-- CreateIndex
CREATE INDEX "MarketingComment_cardId_createdAt_idx" ON "MarketingComment"("cardId", "createdAt");

-- CreateIndex
CREATE INDEX "MarketingComment_groupId_idx" ON "MarketingComment"("groupId");

-- CreateIndex
CREATE INDEX "MarketingChecklistItem_cardId_idx" ON "MarketingChecklistItem"("cardId");

-- CreateIndex
CREATE INDEX "MarketingChecklistItem_activationId_idx" ON "MarketingChecklistItem"("activationId");

-- CreateIndex
CREATE INDEX "MarketingLink_groupId_idx" ON "MarketingLink"("groupId");

-- CreateIndex
CREATE INDEX "MarketingLink_groupId_deletedAt_idx" ON "MarketingLink"("groupId", "deletedAt");

-- CreateIndex
CREATE INDEX "MarketingLog_groupId_createdAt_idx" ON "MarketingLog"("groupId", "createdAt");

-- CreateIndex
CREATE INDEX "MarketingLog_entityType_entityId_idx" ON "MarketingLog"("entityType", "entityId");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingUtm_shortLinkId_key" ON "MarketingUtm"("shortLinkId");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingUtm_qrCodeId_key" ON "MarketingUtm"("qrCodeId");

-- CreateIndex
CREATE INDEX "MarketingUtm_groupId_createdAt_idx" ON "MarketingUtm"("groupId", "createdAt");

-- CreateIndex
CREATE INDEX "MarketingUtm_campaignId_idx" ON "MarketingUtm"("campaignId");

-- CreateIndex
CREATE INDEX "MarketingUtm_groupId_deletedAt_idx" ON "MarketingUtm"("groupId", "deletedAt");

-- CreateIndex
CREATE INDEX "MarketingIdea_groupId_status_idx" ON "MarketingIdea"("groupId", "status");

-- CreateIndex
CREATE INDEX "MarketingIdea_groupId_deletedAt_idx" ON "MarketingIdea"("groupId", "deletedAt");

-- CreateIndex
CREATE INDEX "MarketingCampaign_groupId_status_idx" ON "MarketingCampaign"("groupId", "status");

-- CreateIndex
CREATE INDEX "MarketingCampaign_groupId_deletedAt_idx" ON "MarketingCampaign"("groupId", "deletedAt");

-- CreateIndex
CREATE INDEX "MarketingExpense_groupId_date_idx" ON "MarketingExpense"("groupId", "date");

-- CreateIndex
CREATE INDEX "MarketingExpense_campaignId_idx" ON "MarketingExpense"("campaignId");

-- CreateIndex
CREATE INDEX "MarketingExpense_activationId_idx" ON "MarketingExpense"("activationId");

-- CreateIndex
CREATE INDEX "MarketingExpense_groupId_deletedAt_idx" ON "MarketingExpense"("groupId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingExpense_recurringId_date_key" ON "MarketingExpense"("recurringId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingExpense_groupId_sourceKey_key" ON "MarketingExpense"("groupId", "sourceKey");

-- CreateIndex
CREATE INDEX "MarketingRecurringExpense_groupId_idx" ON "MarketingRecurringExpense"("groupId");

-- CreateIndex
CREATE INDEX "MarketingRecurringExpense_groupId_deletedAt_idx" ON "MarketingRecurringExpense"("groupId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingBudget_groupId_companyId_month_category_key" ON "MarketingBudget"("groupId", "companyId", "month", "category");

-- CreateIndex
CREATE INDEX "MarketingActivation_groupId_startAt_idx" ON "MarketingActivation"("groupId", "startAt");

-- CreateIndex
CREATE INDEX "MarketingActivation_groupId_deletedAt_idx" ON "MarketingActivation"("groupId", "deletedAt");

-- CreateIndex
CREATE INDEX "MarketingPartner_groupId_status_idx" ON "MarketingPartner"("groupId", "status");

-- CreateIndex
CREATE INDEX "MarketingPartner_groupId_deletedAt_idx" ON "MarketingPartner"("groupId", "deletedAt");

-- CreateIndex
CREATE INDEX "MarketingPartnerContact_partnerId_at_idx" ON "MarketingPartnerContact"("partnerId", "at");

-- CreateIndex
CREATE INDEX "MarketingQuote_groupId_idx" ON "MarketingQuote"("groupId");

-- CreateIndex
CREATE INDEX "MarketingQuote_cardId_idx" ON "MarketingQuote"("cardId");

-- CreateIndex
CREATE INDEX "MarketingQuote_partnerId_idx" ON "MarketingQuote"("partnerId");

-- CreateIndex
CREATE INDEX "MarketingQuote_groupId_deletedAt_idx" ON "MarketingQuote"("groupId", "deletedAt");

-- CreateIndex
CREATE INDEX "MarketingLibraryFolder_groupId_companyId_idx" ON "MarketingLibraryFolder"("groupId", "companyId");

-- CreateIndex
CREATE INDEX "MarketingLibraryFolder_parentId_idx" ON "MarketingLibraryFolder"("parentId");

-- CreateIndex
CREATE INDEX "MarketingLibraryFolder_groupId_deletedAt_idx" ON "MarketingLibraryFolder"("groupId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingLibraryItem_assetId_key" ON "MarketingLibraryItem"("assetId");

-- CreateIndex
CREATE INDEX "MarketingLibraryItem_groupId_companyId_folderId_idx" ON "MarketingLibraryItem"("groupId", "companyId", "folderId");

-- CreateIndex
CREATE INDEX "MarketingLibraryItem_groupId_createdAt_idx" ON "MarketingLibraryItem"("groupId", "createdAt");

-- CreateIndex
CREATE INDEX "MarketingLibraryItem_groupId_deletedAt_idx" ON "MarketingLibraryItem"("groupId", "deletedAt");

-- CreateIndex
CREATE INDEX "MarketingLibraryUsage_itemId_idx" ON "MarketingLibraryUsage"("itemId");

-- CreateIndex
CREATE INDEX "MarketingLibraryUsage_cardId_idx" ON "MarketingLibraryUsage"("cardId");

-- CreateIndex
CREATE INDEX "MarketingCardTask_activityId_idx" ON "MarketingCardTask"("activityId");

-- CreateIndex
CREATE INDEX "MarketingCardTask_groupId_companyId_idx" ON "MarketingCardTask"("groupId", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingCardTask_cardId_activityId_key" ON "MarketingCardTask"("cardId", "activityId");

-- CreateIndex
CREATE INDEX "MarketingSocialAccount_groupId_companyId_idx" ON "MarketingSocialAccount"("groupId", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingSocialAccount_groupId_network_externalId_key" ON "MarketingSocialAccount"("groupId", "network", "externalId");

-- CreateIndex
CREATE INDEX "MarketingPublication_status_scheduledAt_idx" ON "MarketingPublication"("status", "scheduledAt");

-- CreateIndex
CREATE INDEX "MarketingPublication_groupId_companyId_idx" ON "MarketingPublication"("groupId", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingPublication_cardId_network_key" ON "MarketingPublication"("cardId", "network");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingPostMetric_publicationId_date_key" ON "MarketingPostMetric"("publicationId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingCampaignAdLink_campaignId_accountId_externalCampai_key" ON "MarketingCampaignAdLink"("campaignId", "accountId", "externalCampaignId");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingAdMetricDay_adLinkId_date_key" ON "MarketingAdMetricDay"("adLinkId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingAppToken_tokenHash_key" ON "MarketingAppToken"("tokenHash");

-- CreateIndex
CREATE INDEX "MarketingAppToken_groupId_companyId_idx" ON "MarketingAppToken"("groupId", "companyId");

-- CreateIndex
CREATE INDEX "MarketingAppMetricDay_groupId_date_idx" ON "MarketingAppMetricDay"("groupId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingAppMetricDay_companyId_date_metric_dimension_key" ON "MarketingAppMetricDay"("companyId", "date", "metric", "dimension");

-- CreateIndex
CREATE INDEX "MarketingCadenceGoal_groupId_idx" ON "MarketingCadenceGoal"("groupId");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingCadenceGoal_companyId_network_key" ON "MarketingCadenceGoal"("companyId", "network");

-- CreateIndex
CREATE UNIQUE INDEX "BookingPage_userId_key" ON "BookingPage"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "BookingPage_slug_key" ON "BookingPage"("slug");

-- CreateIndex
CREATE INDEX "BookingEventType_pageId_archivedAt_idx" ON "BookingEventType"("pageId", "archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "BookingEventType_pageId_slug_key" ON "BookingEventType"("pageId", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "Booking_manageToken_key" ON "Booking"("manageToken");

-- CreateIndex
CREATE UNIQUE INDEX "Booking_eventId_key" ON "Booking"("eventId");

-- CreateIndex
CREATE INDEX "Booking_hostId_status_startAt_idx" ON "Booking"("hostId", "status", "startAt");

-- CreateIndex
CREATE INDEX "Booking_eventTypeId_startAt_idx" ON "Booking"("eventTypeId", "startAt");

-- CreateIndex
CREATE INDEX "Booking_inviteeEmail_idx" ON "Booking"("inviteeEmail");

-- CreateIndex
CREATE INDEX "Booking_status_startAt_idx" ON "Booking"("status", "startAt");

-- CreateIndex
CREATE UNIQUE INDEX "BookingSingleUseLink_token_key" ON "BookingSingleUseLink"("token");

-- CreateIndex
CREATE UNIQUE INDEX "BookingSingleUseLink_bookingId_key" ON "BookingSingleUseLink"("bookingId");

-- CreateIndex
CREATE INDEX "BookingSingleUseLink_eventTypeId_createdAt_idx" ON "BookingSingleUseLink"("eventTypeId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "TeamMeeting_googleEventId_key" ON "TeamMeeting"("googleEventId");

-- CreateIndex
CREATE INDEX "TeamMeeting_organizerId_startAt_idx" ON "TeamMeeting"("organizerId", "startAt");

-- CreateIndex
CREATE INDEX "TeamMeeting_status_startAt_idx" ON "TeamMeeting"("status", "startAt");

-- CreateIndex
CREATE INDEX "FinanceMember_userId_idx" ON "FinanceMember"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceEntry_fiscalNoteId_key" ON "FinanceEntry"("fiscalNoteId");

-- CreateIndex
CREATE INDEX "FinanceEntry_companyId_date_idx" ON "FinanceEntry"("companyId", "date");

-- CreateIndex
CREATE INDEX "FinanceEntry_companyId_status_dueDate_idx" ON "FinanceEntry"("companyId", "status", "dueDate");

-- CreateIndex
CREATE INDEX "FinanceEntry_companyId_deletedAt_idx" ON "FinanceEntry"("companyId", "deletedAt");

-- CreateIndex
CREATE INDEX "FinanceEntry_marketingGroupId_date_idx" ON "FinanceEntry"("marketingGroupId", "date");

-- CreateIndex
CREATE INDEX "FinanceEntry_campaignId_idx" ON "FinanceEntry"("campaignId");

-- CreateIndex
CREATE INDEX "FinanceEntry_activationId_idx" ON "FinanceEntry"("activationId");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceEntry_recurringId_date_key" ON "FinanceEntry"("recurringId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceEntry_marketingGroupId_sourceKey_key" ON "FinanceEntry"("marketingGroupId", "sourceKey");

-- CreateIndex
CREATE INDEX "FinanceRecurring_companyId_deletedAt_idx" ON "FinanceRecurring"("companyId", "deletedAt");

-- CreateIndex
CREATE INDEX "FinanceRecurring_marketingGroupId_idx" ON "FinanceRecurring"("marketingGroupId");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceBudget_companyId_month_category_key" ON "FinanceBudget"("companyId", "month", "category");

-- CreateIndex
CREATE INDEX "FiscalNote_companyId_competence_idx" ON "FiscalNote"("companyId", "competence");

-- CreateIndex
CREATE INDEX "FiscalNote_userId_competence_idx" ON "FiscalNote"("userId", "competence");

-- CreateIndex
CREATE INDEX "FiscalNote_companyId_status_idx" ON "FiscalNote"("companyId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceFile_storagePath_key" ON "FinanceFile"("storagePath");

-- CreateIndex
CREATE INDEX "FinanceFile_fiscalNoteId_idx" ON "FinanceFile"("fiscalNoteId");

-- CreateIndex
CREATE INDEX "FinanceFile_entryId_idx" ON "FinanceFile"("entryId");

-- CreateIndex
CREATE INDEX "FinanceFile_status_createdAt_idx" ON "FinanceFile"("status", "createdAt");

-- CreateIndex
CREATE INDEX "FinanceLog_companyId_createdAt_idx" ON "FinanceLog"("companyId", "createdAt");

-- CreateIndex
CREATE INDEX "FinanceLog_entityType_entityId_idx" ON "FinanceLog"("entityType", "entityId");

-- AddForeignKey
ALTER TABLE "UserAvatar" ADD CONSTRAINT "UserAvatar_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserCompany" ADD CONSTRAINT "UserCompany_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserCompany" ADD CONSTRAINT "UserCompany_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quarter" ADD CONSTRAINT "Quarter_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Month" ADD CONSTRAINT "Month_quarterId_fkey" FOREIGN KEY ("quarterId") REFERENCES "Quarter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Activity" ADD CONSTRAINT "Activity_monthId_fkey" FOREIGN KEY ("monthId") REFERENCES "Month"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Activity" ADD CONSTRAINT "Activity_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Activity"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Activity" ADD CONSTRAINT "Activity_recurrenceId_fkey" FOREIGN KEY ("recurrenceId") REFERENCES "ActivityRecurrence"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityTestSignal" ADD CONSTRAINT "ActivityTestSignal_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityTestSignal" ADD CONSTRAINT "ActivityTestSignal_setById_fkey" FOREIGN KEY ("setById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityTestCheck" ADD CONSTRAINT "ActivityTestCheck_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityTestCheck" ADD CONSTRAINT "ActivityTestCheck_checkedById_fkey" FOREIGN KEY ("checkedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriveFolder" ADD CONSTRAINT "DriveFolder_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriveFolder" ADD CONSTRAINT "DriveFolder_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriveFolder" ADD CONSTRAINT "DriveFolder_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "DriveFolder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriveFile" ADD CONSTRAINT "DriveFile_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriveFile" ADD CONSTRAINT "DriveFile_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriveFile" ADD CONSTRAINT "DriveFile_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "DriveFolder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriveShareLink" ADD CONSTRAINT "DriveShareLink_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "DriveFile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriveShareLink" ADD CONSTRAINT "DriveShareLink_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tag" ADD CONSTRAINT "Tag_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tag" ADD CONSTRAINT "Tag_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityTag" ADD CONSTRAINT "ActivityTag_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityTag" ADD CONSTRAINT "ActivityTag_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "Tag"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityDoc" ADD CONSTRAINT "ActivityDoc_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityDoc" ADD CONSTRAINT "ActivityDoc_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityResponsible" ADD CONSTRAINT "ActivityResponsible_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityResponsible" ADD CONSTRAINT "ActivityResponsible_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityRecurrence" ADD CONSTRAINT "ActivityRecurrence_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityRecurrence" ADD CONSTRAINT "ActivityRecurrence_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityRecurrenceResponsible" ADD CONSTRAINT "ActivityRecurrenceResponsible_recurrenceId_fkey" FOREIGN KEY ("recurrenceId") REFERENCES "ActivityRecurrence"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityRecurrenceResponsible" ADD CONSTRAINT "ActivityRecurrenceResponsible_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityRecurrenceTag" ADD CONSTRAINT "ActivityRecurrenceTag_recurrenceId_fkey" FOREIGN KEY ("recurrenceId") REFERENCES "ActivityRecurrence"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityRecurrenceTag" ADD CONSTRAINT "ActivityRecurrenceTag_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "Tag"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityRecurrenceSubtask" ADD CONSTRAINT "ActivityRecurrenceSubtask_recurrenceId_fkey" FOREIGN KEY ("recurrenceId") REFERENCES "ActivityRecurrence"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityRecurrenceException" ADD CONSTRAINT "ActivityRecurrenceException_recurrenceId_fkey" FOREIGN KEY ("recurrenceId") REFERENCES "ActivityRecurrence"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityLog" ADD CONSTRAINT "ActivityLog_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityLog" ADD CONSTRAINT "ActivityLog_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyVariable" ADD CONSTRAINT "CompanyVariable_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoteFolder" ADD CONSTRAINT "NoteFolder_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoteFolder" ADD CONSTRAINT "NoteFolder_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "NoteFolder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Note" ADD CONSTRAINT "Note_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Note" ADD CONSTRAINT "Note_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "NoteFolder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Note" ADD CONSTRAINT "Note_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoteVersion" ADD CONSTRAINT "NoteVersion_noteId_fkey" FOREIGN KEY ("noteId") REFERENCES "Note"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoteAccess" ADD CONSTRAINT "NoteAccess_noteId_fkey" FOREIGN KEY ("noteId") REFERENCES "Note"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoteAccess" ADD CONSTRAINT "NoteAccess_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimeEntry" ADD CONSTRAINT "TimeEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimeEntry" ADD CONSTRAINT "TimeEntry_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimeEntry" ADD CONSTRAINT "TimeEntry_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BugReport" ADD CONSTRAINT "BugReport_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BugReport" ADD CONSTRAINT "BugReport_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BugReport" ADD CONSTRAINT "BugReport_specId_fkey" FOREIGN KEY ("specId") REFERENCES "Spec"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Spec" ADD CONSTRAINT "Spec_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BugReportMessage" ADD CONSTRAINT "BugReportMessage_bugReportId_fkey" FOREIGN KEY ("bugReportId") REFERENCES "BugReport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationLog" ADD CONSTRAINT "NotificationLog_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Repository" ADD CONSTRAINT "Repository_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Repository" ADD CONSTRAINT "Repository_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "GithubConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RepositoryAccess" ADD CONSTRAINT "RepositoryAccess_repositoryId_fkey" FOREIGN KEY ("repositoryId") REFERENCES "Repository"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RepositoryAccess" ADD CONSTRAINT "RepositoryAccess_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoadmapMonth" ADD CONSTRAINT "RoadmapMonth_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoadmapFocus" ADD CONSTRAINT "RoadmapFocus_monthId_fkey" FOREIGN KEY ("monthId") REFERENCES "RoadmapMonth"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoadmapPhoto" ADD CONSTRAINT "RoadmapPhoto_monthId_fkey" FOREIGN KEY ("monthId") REFERENCES "RoadmapMonth"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoadmapEntry" ADD CONSTRAINT "RoadmapEntry_monthId_fkey" FOREIGN KEY ("monthId") REFERENCES "RoadmapMonth"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoadmapMilestone" ADD CONSTRAINT "RoadmapMilestone_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoadmapMilestone" ADD CONSTRAINT "RoadmapMilestone_quarterId_fkey" FOREIGN KEY ("quarterId") REFERENCES "Quarter"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Embedding" ADD CONSTRAINT "Embedding_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShareLink" ADD CONSTRAINT "ShareLink_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Comment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommentReaction" ADD CONSTRAINT "CommentReaction_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "Comment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeedEvent" ADD CONSTRAINT "FeedEvent_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Board" ADD CONSTRAINT "Board_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QrCode" ADD CONSTRAINT "QrCode_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QrCode" ADD CONSTRAINT "QrCode_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "QrFolder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QrScan" ADD CONSTRAINT "QrScan_qrCodeId_fkey" FOREIGN KEY ("qrCodeId") REFERENCES "QrCode"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QrFolder" ADD CONSTRAINT "QrFolder_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QrFolder" ADD CONSTRAINT "QrFolder_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyApiToken" ADD CONSTRAINT "CompanyApiToken_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyApiToken" ADD CONSTRAINT "CompanyApiToken_defaultFolderId_fkey" FOREIGN KEY ("defaultFolderId") REFERENCES "QrFolder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyApiToken" ADD CONSTRAINT "CompanyApiToken_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OcrTemplate" ADD CONSTRAINT "OcrTemplate_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OcrTemplate" ADD CONSTRAINT "OcrTemplate_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OcrWebhook" ADD CONSTRAINT "OcrWebhook_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OcrWebhook" ADD CONSTRAINT "OcrWebhook_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OcrDocument" ADD CONSTRAINT "OcrDocument_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimeBalanceAdjustment" ADD CONSTRAINT "TimeBalanceAdjustment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimeBalanceAdjustment" ADD CONSTRAINT "TimeBalanceAdjustment_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimeBalanceAdjustment" ADD CONSTRAINT "TimeBalanceAdjustment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkSchedule" ADD CONSTRAINT "WorkSchedule_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShortLink" ADD CONSTRAINT "ShortLink_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShortLink" ADD CONSTRAINT "ShortLink_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShortLinkClick" ADD CONSTRAINT "ShortLinkClick_shortLinkId_fkey" FOREIGN KEY ("shortLinkId") REFERENCES "ShortLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeployIntegration" ADD CONSTRAINT "DeployIntegration_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeployWebhookDelivery" ADD CONSTRAINT "DeployWebhookDelivery_integrationId_fkey" FOREIGN KEY ("integrationId") REFERENCES "DeployIntegration"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyGroupCompany" ADD CONSTRAINT "CompanyGroupCompany_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CompanyGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyGroupCompany" ADD CONSTRAINT "CompanyGroupCompany_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyGroupMember" ADD CONSTRAINT "CompanyGroupMember_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CompanyGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyGroupMember" ADD CONSTRAINT "CompanyGroupMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingCard" ADD CONSTRAINT "MarketingCard_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CompanyGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingCard" ADD CONSTRAINT "MarketingCard_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "MarketingCampaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingCardVersion" ADD CONSTRAINT "MarketingCardVersion_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "MarketingCard"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingAsset" ADD CONSTRAINT "MarketingAsset_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CompanyGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingAsset" ADD CONSTRAINT "MarketingAsset_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "MarketingCard"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingAsset" ADD CONSTRAINT "MarketingAsset_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "MarketingCardVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingAsset" ADD CONSTRAINT "MarketingAsset_activationId_fkey" FOREIGN KEY ("activationId") REFERENCES "MarketingActivation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingAsset" ADD CONSTRAINT "MarketingAsset_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "MarketingQuote"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingComment" ADD CONSTRAINT "MarketingComment_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "MarketingCard"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingChecklistItem" ADD CONSTRAINT "MarketingChecklistItem_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "MarketingCard"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingChecklistItem" ADD CONSTRAINT "MarketingChecklistItem_activationId_fkey" FOREIGN KEY ("activationId") REFERENCES "MarketingActivation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingLink" ADD CONSTRAINT "MarketingLink_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CompanyGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingLinkFavorite" ADD CONSTRAINT "MarketingLinkFavorite_linkId_fkey" FOREIGN KEY ("linkId") REFERENCES "MarketingLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingLog" ADD CONSTRAINT "MarketingLog_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CompanyGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingUtm" ADD CONSTRAINT "MarketingUtm_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CompanyGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingUtm" ADD CONSTRAINT "MarketingUtm_shortLinkId_fkey" FOREIGN KEY ("shortLinkId") REFERENCES "ShortLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingUtm" ADD CONSTRAINT "MarketingUtm_qrCodeId_fkey" FOREIGN KEY ("qrCodeId") REFERENCES "QrCode"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingUtm" ADD CONSTRAINT "MarketingUtm_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "MarketingCampaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingIdea" ADD CONSTRAINT "MarketingIdea_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CompanyGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingIdeaLike" ADD CONSTRAINT "MarketingIdeaLike_ideaId_fkey" FOREIGN KEY ("ideaId") REFERENCES "MarketingIdea"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingCampaign" ADD CONSTRAINT "MarketingCampaign_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CompanyGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingExpense" ADD CONSTRAINT "MarketingExpense_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CompanyGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingExpense" ADD CONSTRAINT "MarketingExpense_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "MarketingCampaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingExpense" ADD CONSTRAINT "MarketingExpense_activationId_fkey" FOREIGN KEY ("activationId") REFERENCES "MarketingActivation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingExpense" ADD CONSTRAINT "MarketingExpense_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "MarketingCard"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingExpense" ADD CONSTRAINT "MarketingExpense_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "MarketingPartner"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingExpense" ADD CONSTRAINT "MarketingExpense_recurringId_fkey" FOREIGN KEY ("recurringId") REFERENCES "MarketingRecurringExpense"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingRecurringExpense" ADD CONSTRAINT "MarketingRecurringExpense_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CompanyGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingBudget" ADD CONSTRAINT "MarketingBudget_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CompanyGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingActivation" ADD CONSTRAINT "MarketingActivation_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CompanyGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingActivation" ADD CONSTRAINT "MarketingActivation_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "MarketingPartner"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingPartner" ADD CONSTRAINT "MarketingPartner_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CompanyGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingPartnerContact" ADD CONSTRAINT "MarketingPartnerContact_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "MarketingPartner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingQuote" ADD CONSTRAINT "MarketingQuote_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CompanyGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingQuote" ADD CONSTRAINT "MarketingQuote_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "MarketingPartner"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingQuote" ADD CONSTRAINT "MarketingQuote_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "MarketingCard"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingQuote" ADD CONSTRAINT "MarketingQuote_activationId_fkey" FOREIGN KEY ("activationId") REFERENCES "MarketingActivation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingLibraryFolder" ADD CONSTRAINT "MarketingLibraryFolder_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CompanyGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingLibraryFolder" ADD CONSTRAINT "MarketingLibraryFolder_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "MarketingLibraryFolder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingLibraryItem" ADD CONSTRAINT "MarketingLibraryItem_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CompanyGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingLibraryItem" ADD CONSTRAINT "MarketingLibraryItem_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "MarketingLibraryFolder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingLibraryItem" ADD CONSTRAINT "MarketingLibraryItem_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "MarketingAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingLibraryUsage" ADD CONSTRAINT "MarketingLibraryUsage_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "MarketingLibraryItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingLibraryUsage" ADD CONSTRAINT "MarketingLibraryUsage_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "MarketingCard"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingCardTask" ADD CONSTRAINT "MarketingCardTask_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CompanyGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingCardTask" ADD CONSTRAINT "MarketingCardTask_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "MarketingCard"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingCardTask" ADD CONSTRAINT "MarketingCardTask_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingSocialAccount" ADD CONSTRAINT "MarketingSocialAccount_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CompanyGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingPublication" ADD CONSTRAINT "MarketingPublication_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CompanyGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingPublication" ADD CONSTRAINT "MarketingPublication_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "MarketingCard"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingPublication" ADD CONSTRAINT "MarketingPublication_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "MarketingSocialAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingPostMetric" ADD CONSTRAINT "MarketingPostMetric_publicationId_fkey" FOREIGN KEY ("publicationId") REFERENCES "MarketingPublication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingCampaignAdLink" ADD CONSTRAINT "MarketingCampaignAdLink_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CompanyGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingCampaignAdLink" ADD CONSTRAINT "MarketingCampaignAdLink_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "MarketingCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingCampaignAdLink" ADD CONSTRAINT "MarketingCampaignAdLink_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "MarketingSocialAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingAdMetricDay" ADD CONSTRAINT "MarketingAdMetricDay_adLinkId_fkey" FOREIGN KEY ("adLinkId") REFERENCES "MarketingCampaignAdLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingAppToken" ADD CONSTRAINT "MarketingAppToken_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CompanyGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingAppMetricDay" ADD CONSTRAINT "MarketingAppMetricDay_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CompanyGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingNotifyPref" ADD CONSTRAINT "MarketingNotifyPref_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CompanyGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingCadenceGoal" ADD CONSTRAINT "MarketingCadenceGoal_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CompanyGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingPage" ADD CONSTRAINT "BookingPage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingEventType" ADD CONSTRAINT "BookingEventType_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "BookingPage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_eventTypeId_fkey" FOREIGN KEY ("eventTypeId") REFERENCES "BookingEventType"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_hostId_fkey" FOREIGN KEY ("hostId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingSingleUseLink" ADD CONSTRAINT "BookingSingleUseLink_eventTypeId_fkey" FOREIGN KEY ("eventTypeId") REFERENCES "BookingEventType"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingSingleUseLink" ADD CONSTRAINT "BookingSingleUseLink_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingReminder" ADD CONSTRAINT "BookingReminder_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserPreference" ADD CONSTRAINT "UserPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceMember" ADD CONSTRAINT "FinanceMember_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceMember" ADD CONSTRAINT "FinanceMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceSettings" ADD CONSTRAINT "FinanceSettings_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceEntry" ADD CONSTRAINT "FinanceEntry_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceEntry" ADD CONSTRAINT "FinanceEntry_recurringId_fkey" FOREIGN KEY ("recurringId") REFERENCES "FinanceRecurring"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceEntry" ADD CONSTRAINT "FinanceEntry_fiscalNoteId_fkey" FOREIGN KEY ("fiscalNoteId") REFERENCES "FiscalNote"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceEntry" ADD CONSTRAINT "FinanceEntry_marketingGroupId_fkey" FOREIGN KEY ("marketingGroupId") REFERENCES "CompanyGroup"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceEntry" ADD CONSTRAINT "FinanceEntry_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "MarketingCampaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceEntry" ADD CONSTRAINT "FinanceEntry_activationId_fkey" FOREIGN KEY ("activationId") REFERENCES "MarketingActivation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceEntry" ADD CONSTRAINT "FinanceEntry_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "MarketingCard"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceEntry" ADD CONSTRAINT "FinanceEntry_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "MarketingPartner"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceRecurring" ADD CONSTRAINT "FinanceRecurring_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceRecurring" ADD CONSTRAINT "FinanceRecurring_marketingGroupId_fkey" FOREIGN KEY ("marketingGroupId") REFERENCES "CompanyGroup"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceBudget" ADD CONSTRAINT "FinanceBudget_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FiscalNote" ADD CONSTRAINT "FiscalNote_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceFile" ADD CONSTRAINT "FinanceFile_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceFile" ADD CONSTRAINT "FinanceFile_fiscalNoteId_fkey" FOREIGN KEY ("fiscalNoteId") REFERENCES "FiscalNote"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceFile" ADD CONSTRAINT "FinanceFile_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "FinanceEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceLog" ADD CONSTRAINT "FinanceLog_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancePaymentProfile" ADD CONSTRAINT "FinancePaymentProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

