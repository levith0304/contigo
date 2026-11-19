export {
  createDataDbConnection,
  DB_NAME,
  DB_VERSION,
  openDataDb,
  type DataDb,
  type DataDbConnection,
  type DataDbHooks,
  type DbSource,
} from './db';
export { StorageError, type StorageErrorCode } from './errors';
export {
  createCryptoMetaRepository,
  type CryptoMetaRepository,
} from './crypto-meta-repository';
export {
  assertEnvelope,
  createSecureRecordsRepository,
  type KindListing,
  type RecordChanges,
  type SecureRecordsRepository,
} from './secure-records-repository';
export { createSettingsRepository, type SettingsRepository } from './settings-repository';
export { createAcademyRepository, type AcademyRepository, type QuizAttempt } from './academy-repository';
export { createCoinLedger, entryHash, GENESIS_HASH, verifyChain, type ChainCheck, type CoinDraft, type CoinLedger } from './coin-ledger';
export { isPrecache, wipeLocalData, type WipeDeps, type WipeResult } from './wipe';
export {
  createContentRepository,
  type ContentRepository,
  type PendingContent,
  type VerifiedPackage,
} from './content-repository';
export {
  CONTENT_SCHEMA_VERSION,
  collectManifestIssues,
  isCalendarDate,
  isContentManifest,
  type ContentManifest,
  type ContentModule,
  type Guide,
  type GuideReviewStatus,
  type GuideStep,
  type HelpDirectoryEntry,
  type ReportFormat,
} from './content-manifest';
export type {
  AcademyProgress,
  CoinEntry,
  CoinKind,
  UnlockedFormat,
  QuizResult,
  ContentSlot,
  CryptoMetaReplacement,
  CryptoMetaV1,
  CryptoMetaWritable,
  DekEntry,
  EncryptedRecordV1,
  InstalledContent,
  SecureKind,
  SettingsRecord,
  StorageSettings,
  LockoutState,
  SealRecord,
  WrappedDek,
} from './types';
