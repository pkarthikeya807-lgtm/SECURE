import type { MatrixEncryptedFileInfo } from '../lib/encryptedMedia';

export type MessageKind = 'text' | 'image' | 'video' | 'system' | 'undecryptable';

export type DeliveryStatus = 'sending' | 'sent' | 'read' | 'failed';

export interface ReactionSummary {
  key: string;
  count: number;
  reactedByMe: boolean;
  myEventId?: string;
}

export interface ReplyReference {
  eventId: string;
  senderId: string;
  preview: string;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  isMine: boolean;
  kind: MessageKind;
  body: string;
  timestamp: number;
  status: DeliveryStatus;
  encrypted: boolean;
  redacted: boolean;
  replyTo?: ReplyReference;
  reactions: ReactionSummary[];
  media?: {
    encryptedFile: MatrixEncryptedFileInfo;
    mimeType: string;
    size?: number;
    width?: number;
    height?: number;
    filename: string;
  };
}

export type PresenceStatus = 'online' | 'unavailable' | 'offline';

export interface ManagedDevice {
  deviceId: string;
  displayName: string;
  lastSeenTs?: number;
  lastSeenIp?: string;
  isCurrent: boolean;
  verified: boolean;
  userId: string;
}

export interface PendingVerification {
  requestId: string;
  otherUserId: string;
  otherDeviceId?: string;
  phase: 'requested' | 'ready' | 'sas' | 'confirming' | 'done' | 'cancelled';
  initiatedByMe: boolean;
  emojis?: Array<{ symbol: string; description: string }>;
  decimals?: [number, number, number];
  cancelReason?: string;
}

export type ActiveCallMode = 'webrtc' | 'element-call';

export interface ActiveCallState {
  mode: ActiveCallMode;
  callId: string;
  type: 'voice' | 'video';
  direction: 'inbound' | 'outbound';
  state:
    | 'ringing'
    | 'connecting'
    | 'connected'
    | 'ended'
    | 'failed';
  micMuted: boolean;
  cameraMuted: boolean;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  startedAt: number | null;
  connectedAt: number | null;
  error?: string;
  /** Explicitly describes actual encryption guarantees — never overstated! */
  encryptionLabel: string;
  encryptionVerified: boolean;
  embedUrl?: string;
}

export interface PendingUpload {
  localId: string;
  filename: string;
  kind: 'image' | 'video';
  percent: number;
  error?: string;
}

export interface ProfileInfo {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
}

export interface SecurityStatus {
  rustCryptoActive: boolean;
  crossSigningReady: boolean;
  secretStorageReady: boolean;
  keyBackupEnabled: boolean;
  keyBackupVersion: string | null;
  partnerVerified: boolean;
  currentDeviceVerified: boolean;
  unexpectedMembers: string[];
}
