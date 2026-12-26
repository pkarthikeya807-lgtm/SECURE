import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as sdk from 'matrix-js-sdk';
import {
  CallEvent,
  ClientEvent,
  EventStatus,
  EventType,
  MatrixEventEvent,
  MsgType,
  Preset,
  RelationType,
  RoomEvent,
  RoomMemberEvent,
  UserEvent,
  Visibility,
  type MatrixCall,
  type MatrixClient,
  type MatrixEvent,
  type Room,
  type RoomMember,
} from 'matrix-js-sdk';
import { CallErrorCode, CallState, CallType } from 'matrix-js-sdk/lib/webrtc/call';
import { CallEventHandlerEvent } from 'matrix-js-sdk/lib/webrtc/callEventHandler';
import {
  CryptoEvent,
  VerificationPhase,
  VerificationRequestEvent,
  VerifierEvent,
  type ShowSasCallbacks,
  type VerificationRequest,
  type Verifier,
} from 'matrix-js-sdk/lib/crypto-api';
import { loadAppConfig, type AppConfig } from '../lib/config';
import {
  getPartnerUserId,
  isAllowlistedUser,
  resolveMatrixUserId,
  validateRoomMembership,
} from '../lib/accessControl';
import { secureLogger } from '../lib/secureLogger';
import {
  clearSessionMetadata,
  loadSession,
  loadThemePreference,
  saveSession,
  saveThemePreference,
  wipeLocalCryptoStores,
  type ThemeMode,
} from '../lib/storage';
import { encryptAndUploadMedia, type MatrixEncryptedFileInfo } from '../lib/encryptedMedia';
import { buildElementCallEmbedUrl } from '../lib/elementCall';
import {
  aggregateReactions,
  stripReplyFallback,
  truncatePreview,
  type RawReactionEvent,
} from '../lib/messageHelpers';
import type {
  ActiveCallState,
  ChatMessage,
  DeliveryStatus,
  ManagedDevice,
  PendingUpload,
  PendingVerification,
  PresenceStatus,
  ProfileInfo,
  SecurityStatus,
} from '../types/chat';

export type AuthStatus = 'initializing' | 'unauthenticated' | 'authenticating' | 'ready' | 'error';

export interface MatrixContextValue {
  config: AppConfig;
  authStatus: AuthStatus;
  authError: string | null;
  client: MatrixClient | null;
  currentUserId: string | null;
  partnerUserId: string | null;
  roomId: string | null;
  myProfile: ProfileInfo | null;
  partnerProfile: ProfileInfo | null;
  partnerPresence: PresenceStatus;
  partnerTyping: boolean;
  messages: ChatMessage[];
  pendingUploads: PendingUpload[];
  ownDevices: ManagedDevice[];
  partnerDevices: ManagedDevice[];
  security: SecurityStatus;
  verification: PendingVerification | null;
  activeCall: ActiveCallState | null;
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  login: (identifier: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  sendMessage: (text: string, replyTo?: ChatMessage | null) => Promise<void>;
  sendMediaFile: (file: File) => Promise<void>;
  toggleReaction: (targetEventId: string, emoji: string) => Promise<void>;
  deleteMessage: (eventId: string) => Promise<void>;
  sendTypingIndicator: (isTyping: boolean) => void;
  markRoomRead: () => void;
  refreshDevicesAndSecurity: () => Promise<void>;
  revokeDevice: (deviceId: string, password: string) => Promise<void>;
  updateProfile: (displayName: string, avatarFile?: File | null) => Promise<void>;
  startPartnerVerification: () => Promise<void>;
  startOwnDeviceVerification: (deviceId?: string) => Promise<void>;
  acceptVerification: () => Promise<void>;
  confirmSasMatch: () => Promise<void>;
  rejectSasMismatch: () => void;
  cancelVerification: () => void;
  setupKeyBackup: (passphrase?: string) => Promise<{ recoveryKey: string }>;
  restoreKeyBackup: (passphraseOrKey: string) => Promise<{ imported: number; total: number }>;
  exportRoomKeysJson: () => Promise<string>;
  startCall: (type: 'voice' | 'video', preferElementCall?: boolean) => Promise<void>;
  answerCall: () => Promise<void>;
  hangupCall: () => void;
  toggleMicMute: () => void;
  toggleCameraMute: () => void;
}

const MatrixContext = createContext<MatrixContextValue | null>(null);

function extractReplyId(content: Record<string, unknown>): string | undefined {
  const relates = content['m.relates_to'] as Record<string, unknown> | undefined;
  const reply = relates?.['m.in_reply_to'] as Record<string, unknown> | undefined;
  return typeof reply?.event_id === 'string' ? reply.event_id : undefined;
}

function getEncryptionStatusDefaults(): SecurityStatus {
  return {
    rustCryptoActive: false,
    crossSigningReady: false,
    secretStorageReady: false,
    keyBackupEnabled: false,
    keyBackupVersion: null,
    partnerVerified: false,
    currentDeviceVerified: false,
    unexpectedMembers: [],
  };
}

export const MatrixProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const config = useMemo(() => loadAppConfig(), []);

  const [authStatus, setAuthStatus] = useState<AuthStatus>('initializing');
  const [authError, setAuthError] = useState<string | null>(null);
  const [client, setClient] = useState<MatrixClient | null>(null);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [myProfile, setMyProfile] = useState<ProfileInfo | null>(null);
  const [partnerProfile, setPartnerProfile] = useState<ProfileInfo | null>(null);
  const [partnerPresence, setPartnerPresence] = useState<PresenceStatus>('offline');
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pendingUploads, setPendingUploads] = useState<PendingUpload[]>([]);
  const [ownDevices, setOwnDevices] = useState<ManagedDevice[]>([]);
  const [partnerDevices, setPartnerDevices] = useState<ManagedDevice[]>([]);
  const [security, setSecurity] = useState<SecurityStatus>(getEncryptionStatusDefaults);
  const [verification, setVerification] = useState<PendingVerification | null>(null);
  const [activeCall, setActiveCall] = useState<ActiveCallState | null>(null);
  const [theme, setThemeState] = useState<ThemeMode>(() => loadThemePreference());

  const clientRef = useRef<MatrixClient | null>(null);
  const roomIdRef = useRef<string | null>(null);
  const callRef = useRef<MatrixCall | null>(null);
  const verificationReqRef = useRef<VerificationRequest | null>(null);
  const verifierRef = useRef<Verifier | null>(null);
  const sasCallbacksRef = useRef<ShowSasCallbacks | null>(null);
  const avatarObjectUrlsRef = useRef<string[]>([]);

  const currentUserId = client?.getUserId() ?? null;
  const partnerUserId = useMemo(
    () => (currentUserId ? getPartnerUserId(currentUserId, config.allowedUserIds) : null),
    [currentUserId, config.allowedUserIds]
  );

  // Sync theme to <html>
  useEffect(() => {
    saveThemePreference(theme);
  }, [theme]);

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next);
  }, []);

  // Helper to fetch authenticated avatar blob URL safely (no token in <img> src!)
  const resolveAvatarObjectUrl = useCallback(
    async (mxClient: MatrixClient, mxcUrl: string | undefined): Promise<string | null> => {
      if (!mxcUrl || !mxcUrl.startsWith('mxc://')) return null;
      const httpUrl = mxClient.mxcUrlToHttp(mxcUrl, 192, 192, 'crop', false, true, true);
      if (!httpUrl) return null;
      try {
        const res = await fetch(httpUrl, {
          headers: mxClient.getAccessToken()
            ? { Authorization: `Bearer ${mxClient.getAccessToken()}` }
            : {},
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
        });
        if (!res.ok) return null;
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        avatarObjectUrlsRef.current.push(url);
        return url;
      } catch {
        return null;
      }
    },
    []
  );

  const loadProfiles = useCallback(
    async (mxClient: MatrixClient, meId: string, partnerId: string | null) => {
      try {
        const me = await mxClient.getProfileInfo(meId);
        const myAvatar = await resolveAvatarObjectUrl(mxClient, me.avatar_url);
        setMyProfile({
          userId: meId,
          displayName: me.displayname || meId.slice(1).split(':')[0],
          avatarUrl: myAvatar,
        });
      } catch {
        setMyProfile({
          userId: meId,
          displayName: meId.slice(1).split(':')[0],
          avatarUrl: null,
        });
      }

      if (partnerId) {
        try {
          const p = await mxClient.getProfileInfo(partnerId);
          const pAvatar = await resolveAvatarObjectUrl(mxClient, p.avatar_url);
          setPartnerProfile({
            userId: partnerId,
            displayName: p.displayname || partnerId.slice(1).split(':')[0],
            avatarUrl: pAvatar,
          });
        } catch {
          setPartnerProfile({
            userId: partnerId,
            displayName: partnerId.slice(1).split(':')[0],
            avatarUrl: null,
          });
        }
      }
    },
    [resolveAvatarObjectUrl]
  );

  // Build chat messages from room live timeline (decrypted client-side by Rust Crypto)
  const rebuildMessages = useCallback(
    (mxClient: MatrixClient, activeRoom: Room) => {
      const meId = mxClient.getUserId() ?? '';
      const otherId = getPartnerUserId(meId, config.allowedUserIds);
      const events = activeRoom.getLiveTimeline().getEvents();

      const memberIds = activeRoom
        .getMembers()
        .filter((m) => m.membership === 'join' || m.membership === 'invite')
        .map((m) => m.userId);
      const membershipCheck = validateRoomMembership(memberIds, config.allowedUserIds);
      setSecurity((prev) => ({
        ...prev,
        unexpectedMembers: membershipCheck.unexpectedUsers,
      }));

      // Collect reactions
      const rawReactions: RawReactionEvent[] = [];
      for (const ev of events) {
        if (ev.isRedacted()) continue;
        if (ev.getType() !== EventType.Reaction) continue;
        const content = ev.getContent() as Record<string, unknown>;
        const relates = content['m.relates_to'] as Record<string, unknown> | undefined;
        if (relates?.rel_type !== 'm.annotation') continue;
        if (typeof relates.event_id !== 'string' || typeof relates.key !== 'string') continue;
        rawReactions.push({
          eventId: ev.getId() ?? '',
          senderId: ev.getSender() ?? '',
          targetEventId: relates.event_id,
          key: relates.key,
        });
      }
      const reactionsMap = aggregateReactions(rawReactions, meId);

      // Compute partner read-up-to event index
      const partnerReadId = otherId ? activeRoom.getEventReadUpTo(otherId) : null;
      const partnerReadIdx = partnerReadId
        ? events.findIndex((ev) => ev.getId() === partnerReadId)
        : -1;

      const byId = new Map<string, MatrixEvent>();
      for (const ev of events) {
        const id = ev.getId();
        if (id) byId.set(id, ev);
      }

      const built: ChatMessage[] = [];
      events.forEach((ev, idx) => {
        const evId = ev.getId();
        if (!evId) return;
        const type = ev.getType();
        if (type !== EventType.RoomMessage && !ev.isDecryptionFailure()) return;

        const senderId = ev.getSender() ?? '';
        const isMine = senderId.toLowerCase() === meId.toLowerCase();
        const isRedacted = ev.isRedacted();

        const evStatus = ev.status;
        let status: DeliveryStatus = 'sent';
        if (evStatus === EventStatus.NOT_SENT) {
          status = 'failed';
        } else if (evStatus === EventStatus.SENDING || evStatus === EventStatus.ENCRYPTING) {
          status = 'sending';
        } else if (isMine && partnerReadIdx >= idx) {
          status = 'read';
        }

        if (isRedacted) {
          built.push({
            id: evId,
            senderId,
            isMine,
            kind: 'text',
            body: 'Message deleted',
            timestamp: ev.getTs(),
            status,
            encrypted: ev.isEncrypted(),
            redacted: true,
            reactions: [],
          });
          return;
        }

        if (ev.isDecryptionFailure()) {
          built.push({
            id: evId,
            senderId,
            isMine,
            kind: 'undecryptable',
            body: 'Unable to decrypt this message on this device. Verify your device or restore your recovery key in Privacy & Security.',
            timestamp: ev.getTs(),
            status,
            encrypted: true,
            redacted: false,
            reactions: reactionsMap.get(evId) ?? [],
          });
          return;
        }

        const content = ev.getContent() as Record<string, unknown>;
        const msgtype = typeof content.msgtype === 'string' ? content.msgtype : '';
        const rawBody = typeof content.body === 'string' ? content.body : '';
        const replyEventId = extractReplyId(content);
        let replyTo: ChatMessage['replyTo'];
        if (replyEventId) {
          const target = byId.get(replyEventId);
          const tContent = (target?.getContent() ?? {}) as Record<string, unknown>;
          const tMsgtype = typeof tContent.msgtype === 'string' ? tContent.msgtype : '';
          const tBody = target?.isRedacted()
            ? 'Deleted message'
            : tMsgtype === 'm.image'
              ? 'Photo'
              : tMsgtype === 'm.video'
                ? 'Video'
                : stripReplyFallback(typeof tContent.body === 'string' ? tContent.body : 'Message');
          replyTo = {
            eventId: replyEventId,
            senderId: target?.getSender() ?? '',
            preview: truncatePreview(tBody),
          };
        }

        const encryptedFile = content.file as MatrixEncryptedFileInfo | undefined;
        const info = (content.info ?? {}) as Record<string, unknown>;

        if (msgtype === 'm.image' && encryptedFile?.url) {
          built.push({
            id: evId,
            senderId,
            isMine,
            kind: 'image',
            body: rawBody || 'Photo',
            timestamp: ev.getTs(),
            status,
            encrypted: ev.isEncrypted(),
            redacted: false,
            replyTo,
            reactions: reactionsMap.get(evId) ?? [],
            media: {
              encryptedFile,
              mimeType:
                (typeof info.mimetype === 'string' && info.mimetype) ||
                encryptedFile.mimetype ||
                'image/jpeg',
              size: typeof info.size === 'number' ? info.size : undefined,
              width: typeof info.w === 'number' ? info.w : undefined,
              height: typeof info.h === 'number' ? info.h : undefined,
              filename: rawBody || 'photo',
            },
          });
          return;
        }

        if (msgtype === 'm.video' && encryptedFile?.url) {
          built.push({
            id: evId,
            senderId,
            isMine,
            kind: 'video',
            body: rawBody || 'Video',
            timestamp: ev.getTs(),
            status,
            encrypted: ev.isEncrypted(),
            redacted: false,
            replyTo,
            reactions: reactionsMap.get(evId) ?? [],
            media: {
              encryptedFile,
              mimeType:
                (typeof info.mimetype === 'string' && info.mimetype) ||
                encryptedFile.mimetype ||
                'video/mp4',
              size: typeof info.size === 'number' ? info.size : undefined,
              width: typeof info.w === 'number' ? info.w : undefined,
              height: typeof info.h === 'number' ? info.h : undefined,
              filename: rawBody || 'video',
            },
          });
          return;
        }

        if (msgtype === 'm.text' || msgtype === 'm.notice' || msgtype === 'm.emote') {
          built.push({
            id: evId,
            senderId,
            isMine,
            kind: 'text',
            body: stripReplyFallback(rawBody),
            timestamp: ev.getTs(),
            status,
            encrypted: ev.isEncrypted(),
            redacted: false,
            replyTo,
            reactions: reactionsMap.get(evId) ?? [],
          });
        }
      });

      setMessages(built);
    },
    [config.allowedUserIds]
  );

  // Locate or create the exclusive encrypted two-person room
  const ensurePrivateRoom = useCallback(
    async (mxClient: MatrixClient, meId: string, partnerId: string): Promise<string | null> => {
      const rooms = mxClient.getRooms();

      // Accept any valid invite strictly from the authorised partner
      for (const room of rooms) {
        if (room.getMyMembership() === 'invite') {
          const members = room
            .getMembers()
            .filter((m) => m.membership === 'join' || m.membership === 'invite')
            .map((m) => m.userId);
          const check = validateRoomMembership(members, config.allowedUserIds);
          if (check.ok && members.some((id) => id.toLowerCase() === partnerId.toLowerCase())) {
            try {
              await mxClient.joinRoom(room.roomId);
              return room.roomId;
            } catch (err) {
              secureLogger.warn('Failed to accept partner room invite', err);
            }
          }
        }
      }

      // Find an existing joined encrypted room containing only the two authorised users
      const joinedPrivate = rooms.filter((room) => {
        if (room.getMyMembership() !== 'join') return false;
        const activeMembers = room
          .getMembers()
          .filter((m) => m.membership === 'join' || m.membership === 'invite')
          .map((m) => m.userId);
        const check = validateRoomMembership(activeMembers, config.allowedUserIds);
        return check.ok && activeMembers.length <= 2;
      });

      const existingEncrypted = joinedPrivate.find((r) => r.hasEncryptionStateEvent());
      const existing = existingEncrypted ?? joinedPrivate[0];
      if (existing) {
        // Ensure encryption is enabled if not yet set
        if (!existing.hasEncryptionStateEvent()) {
          try {
            await mxClient.sendStateEvent(existing.roomId, EventType.RoomEncryption, {
              algorithm: 'm.megolm.v1.aes-sha2',
            });
          } catch {
            // Room may already be encrypted or permissions restricted
          }
        }
        return existing.roomId;
      }

      // Deterministic creator: lower lexicographic user ID creates the room first to avoid duplicates
      const shouldCreate = meId.toLowerCase() < partnerId.toLowerCase() || rooms.length === 0;
      if (!shouldCreate) return null;

      try {
        const created = await mxClient.createRoom({
          name: config.appName,
          visibility: Visibility.Private,
          preset: Preset.TrustedPrivateChat,
          is_direct: true,
          invite: [partnerId],
          initial_state: [
            {
              type: EventType.RoomEncryption,
              state_key: '',
              content: { algorithm: 'm.megolm.v1.aes-sha2' },
            },
            {
              type: EventType.RoomHistoryVisibility,
              state_key: '',
              content: { history_visibility: 'joined' },
            },
            {
              type: EventType.RoomGuestAccess,
              state_key: '',
              content: { guest_access: 'forbidden' },
            },
          ],
        });
        return created.room_id;
      } catch (err) {
        secureLogger.error('Failed to create encrypted private room', err);
        return null;
      }
    },
    [config.allowedUserIds, config.appName]
  );

  // Refresh devices, cross-signing, secret storage, and key backup status
  const refreshDevicesAndSecurity = useCallback(async () => {
    const mxClient = clientRef.current;
    if (!mxClient) return;
    const meId = mxClient.getUserId();
    if (!meId) return;
    const partnerId = getPartnerUserId(meId, config.allowedUserIds);
    const myDeviceId = mxClient.getDeviceId();
    const crypto = mxClient.getCrypto();

    let nextOwn: ManagedDevice[] = [];
    let nextPartner: ManagedDevice[] = [];
    let currentDeviceVerified = false;
    let partnerVerified = false;
    let crossSigningReady = false;
    let secretStorageReady = false;
    let keyBackupEnabled = false;
    let keyBackupVersion: string | null = null;

    try {
      const devicesRes = await mxClient.getDevices();
      nextOwn = await Promise.all(
        devicesRes.devices.map(async (d) => {
          let verified = false;
          if (crypto) {
            try {
              const status = await crypto.getDeviceVerificationStatus(meId, d.device_id);
              verified = Boolean(status?.isVerified());
            } catch {
              verified = false;
            }
          }
          if (d.device_id === myDeviceId) currentDeviceVerified = verified;
          return {
            deviceId: d.device_id,
            displayName: d.display_name || 'Browser Session',
            lastSeenTs: d.last_seen_ts,
            lastSeenIp: d.last_seen_ip,
            isCurrent: d.device_id === myDeviceId,
            verified,
            userId: meId,
          };
        })
      );
    } catch (err) {
      secureLogger.warn('Could not load own devices', err);
    }

    if (crypto) {
      try {
        crossSigningReady = await crypto.isCrossSigningReady();
        secretStorageReady = await crypto.isSecretStorageReady();
        const backupInfo = await crypto.getKeyBackupInfo();
        keyBackupEnabled = Boolean(backupInfo?.version);
        keyBackupVersion = backupInfo?.version ?? null;

        if (partnerId) {
          const userStatus = await crypto.getUserVerificationStatus(partnerId);
          partnerVerified = userStatus.isVerified();

          const deviceMap = await crypto.getUserDeviceInfo([partnerId], true);
          const pDevices = deviceMap.get(partnerId);
          if (pDevices) {
            nextPartner = await Promise.all(
              Array.from(pDevices.values()).map(async (d) => {
                let verified = false;
                try {
                  const st = await crypto.getDeviceVerificationStatus(partnerId, d.deviceId);
                  verified = Boolean(st?.isVerified());
                } catch {
                  verified = false;
                }
                return {
                  deviceId: d.deviceId,
                  displayName: d.displayName || 'Partner Device',
                  isCurrent: false,
                  verified,
                  userId: partnerId,
                };
              })
            );
          }
        }
      } catch (err) {
        secureLogger.warn('Could not query crypto status', err);
      }
    }

    setOwnDevices(nextOwn.sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent)));
    setPartnerDevices(nextPartner);
    setSecurity((prev) => ({
      ...prev,
      rustCryptoActive: Boolean(crypto),
      crossSigningReady,
      secretStorageReady,
      keyBackupEnabled,
      keyBackupVersion,
      partnerVerified,
      currentDeviceVerified,
    }));
  }, [config.allowedUserIds]);

  // Attach listeners to a VerificationRequest
  const bindVerificationRequest = useCallback(
    (req: VerificationRequest, initiatedByMe: boolean) => {
      verificationReqRef.current = req;
      const updatePhase = () => {
        const phaseMap: Record<VerificationPhase, PendingVerification['phase']> = {
          [VerificationPhase.Unsent]: 'requested',
          [VerificationPhase.Requested]: 'requested',
          [VerificationPhase.Ready]: 'ready',
          [VerificationPhase.Started]: 'sas',
          [VerificationPhase.Cancelled]: 'cancelled',
          [VerificationPhase.Done]: 'done',
        };
        setVerification((prev) => ({
          requestId: req.transactionId ?? 'pending',
          otherUserId: req.otherUserId,
          otherDeviceId: req.otherDeviceId,
          phase: phaseMap[req.phase] ?? 'requested',
          initiatedByMe,
          emojis: prev?.emojis,
          decimals: prev?.decimals,
          cancelReason:
            req.phase === VerificationPhase.Cancelled ? 'Verification cancelled.' : undefined,
        }));

        if (req.phase === VerificationPhase.Done) {
          void refreshDevicesAndSecurity();
        }
      };

      const attachVerifier = (verifier: Verifier) => {
        verifierRef.current = verifier;
        verifier.on(VerifierEvent.ShowSas, (sasEvent: ShowSasCallbacks) => {
          sasCallbacksRef.current = sasEvent;
          setVerification({
            requestId: req.transactionId ?? 'pending',
            otherUserId: req.otherUserId,
            otherDeviceId: req.otherDeviceId,
            phase: 'sas',
            initiatedByMe,
            emojis: sasEvent.sas.emoji?.map(([symbol, description]) => ({
              symbol,
              description,
            })),
            decimals: sasEvent.sas.decimal,
          });
        });
        verifier.on(VerifierEvent.Cancel, () => {
          sasCallbacksRef.current = null;
          setVerification((prev) =>
            prev ? { ...prev, phase: 'cancelled', cancelReason: 'Verification cancelled.' } : null
          );
        });
        verifier.verify().catch(() => {
          setVerification((prev) =>
            prev ? { ...prev, phase: 'cancelled', cancelReason: 'Verification did not complete.' } : null
          );
        });
      };

      req.on(VerificationRequestEvent.Change, () => {
        updatePhase();
        if (req.verifier && verifierRef.current !== req.verifier) {
          attachVerifier(req.verifier);
        }
        // Auto-start SAS when both sides are ready and we initiated
        if (req.phase === VerificationPhase.Ready && initiatedByMe && !req.verifier) {
          req
            .startVerification('m.sas.v1')
            .then((v) => attachVerifier(v))
            .catch((err) => secureLogger.warn('Failed to start SAS verification', err));
        }
      });

      updatePhase();
      if (req.verifier) attachVerifier(req.verifier);
    },
    [refreshDevicesAndSecurity]
  );

  // Attach listeners to a WebRTC MatrixCall
  const bindMatrixCall = useCallback(
    (call: MatrixCall, direction: 'inbound' | 'outbound', type: 'voice' | 'video') => {
      callRef.current = call;

      const syncCallState = (state: CallState) => {
        if (state === CallState.Ended) {
          callRef.current = null;
          setActiveCall(null);
          return;
        }
        let mapped: ActiveCallState['state'] = 'connecting';
        if (state === CallState.Ringing || state === CallState.InviteSent) mapped = 'ringing';
        else if (state === CallState.Connected) mapped = 'connected';
        else mapped = 'connecting';

        setActiveCall((prev) => ({
          mode: 'webrtc',
          callId: call.callId,
          type,
          direction,
          state: mapped,
          micMuted: call.isMicrophoneMuted(),
          cameraMuted: call.isLocalVideoMuted(),
          localStream: call.getLocalFeeds()[0]?.stream ?? prev?.localStream ?? null,
          remoteStream: call.getRemoteFeeds()[0]?.stream ?? prev?.remoteStream ?? null,
          startedAt: prev?.startedAt ?? Date.now(),
          connectedAt:
            mapped === 'connected' ? (prev?.connectedAt ?? Date.now()) : (prev?.connectedAt ?? null),
          encryptionLabel:
            'DTLS-SRTP transport encryption (direct 1:1 WebRTC — not verified Matrix E2EE frame keys)',
          encryptionVerified: false,
        }));
      };

      call.on(CallEvent.State, (state: CallState) => syncCallState(state));
      call.on(CallEvent.FeedsChanged, () => {
        setActiveCall((prev) =>
          prev
            ? {
                ...prev,
                localStream: call.getLocalFeeds()[0]?.stream ?? null,
                remoteStream: call.getRemoteFeeds()[0]?.stream ?? null,
              }
            : null
        );
      });
      call.on(CallEvent.Hangup, () => {
        callRef.current = null;
        setActiveCall(null);
      });
      call.on(CallEvent.Error, (err) => {
        secureLogger.warn('WebRTC call error', err);
        setActiveCall((prev) =>
          prev
            ? { ...prev, state: 'failed', error: err.message || 'Call connection failed.' }
            : null
        );
      });

      syncCallState(call.state);
    },
    []
  );

  // Cleanly stop active client & release object URLs
  const teardownClient = useCallback(() => {
    if (callRef.current) {
      try {
        callRef.current.hangup(CallErrorCode.UserHangup, false);
      } catch {
        // Ignore
      }
      callRef.current = null;
    }
    if (clientRef.current) {
      try {
        clientRef.current.stopClient();
        clientRef.current.removeAllListeners();
      } catch {
        // Ignore
      }
      clientRef.current = null;
    }
    for (const url of avatarObjectUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    avatarObjectUrlsRef.current = [];
    setClient(null);
    setRoomId(null);
    roomIdRef.current = null;
    setMessages([]);
    setPendingUploads([]);
    setOwnDevices([]);
    setPartnerDevices([]);
    setVerification(null);
    setActiveCall(null);
    setSecurity(getEncryptionStatusDefaults());
  }, []);

  // Boot an authenticated MatrixClient with Rust Crypto E2EE
  const startAuthenticatedClient = useCallback(
    async (session: {
      userId: string;
      deviceId: string;
      accessToken: string;
      homeserverUrl: string;
    }) => {
      if (!isAllowlistedUser(session.userId, config.allowedUserIds)) {
        await wipeLocalCryptoStores();
        throw new Error('Access denied. This private space is restricted to its two authorised users.');
      }

      const mxClient = sdk.createClient({
        baseUrl: session.homeserverUrl,
        accessToken: session.accessToken,
        userId: session.userId,
        deviceId: session.deviceId,
        useAuthorizationHeader: true,
        timelineSupport: true,
      });

      // Initialize audited Rust Crypto WASM backend (IndexedDB persistence)
      await mxClient.initRustCrypto({
        useIndexedDB: true,
      });

      // Pre-fetch TURN server credentials for WebRTC calls
      mxClient.turnServer().catch(() => {
        secureLogger.warn('TURN server credentials unavailable; calls may fail across restrictive NATs.');
      });

      clientRef.current = mxClient;
      setClient(mxClient);

      const partnerId = getPartnerUserId(session.userId, config.allowedUserIds);

      // Register listeners BEFORE starting sync
      mxClient.on(ClientEvent.Sync, async (state) => {
        if (state === 'PREPARED') {
          const activeRoomId = await ensurePrivateRoom(mxClient, session.userId, partnerId ?? '');
          if (activeRoomId) {
            roomIdRef.current = activeRoomId;
            setRoomId(activeRoomId);
            const r = mxClient.getRoom(activeRoomId);
            if (r) rebuildMessages(mxClient, r);
          }
          await loadProfiles(mxClient, session.userId, partnerId);
          await refreshDevicesAndSecurity();
          setAuthStatus('ready');
          setAuthError(null);
        } else if (state === 'ERROR') {
          secureLogger.warn('Matrix sync error encountered');
        }
      });

      mxClient.on(RoomEvent.Timeline, (_ev, room) => {
        if (!room || room.roomId !== roomIdRef.current) return;
        rebuildMessages(mxClient, room);
      });

      mxClient.on(RoomEvent.LocalEchoUpdated, (_ev, room) => {
        if (!room || room.roomId !== roomIdRef.current) return;
        rebuildMessages(mxClient, room);
      });

      mxClient.on(RoomEvent.Redaction, (_ev, room) => {
        if (!room || room.roomId !== roomIdRef.current) return;
        rebuildMessages(mxClient, room);
      });

      mxClient.on(RoomEvent.Receipt, (_ev, room) => {
        if (!room || room.roomId !== roomIdRef.current) return;
        rebuildMessages(mxClient, room);
      });

      mxClient.on(MatrixEventEvent.Decrypted, (ev) => {
        if (ev.getRoomId() !== roomIdRef.current) return;
        const room = mxClient.getRoom(roomIdRef.current);
        if (room) rebuildMessages(mxClient, room);
      });

      mxClient.on(RoomEvent.MyMembership, async (_room, membership) => {
        if (membership === 'invite' && !roomIdRef.current && partnerId) {
          const accepted = await ensurePrivateRoom(mxClient, session.userId, partnerId);
          if (accepted) {
            roomIdRef.current = accepted;
            setRoomId(accepted);
            const r = mxClient.getRoom(accepted);
            if (r) rebuildMessages(mxClient, r);
          }
        }
      });

      mxClient.on(RoomMemberEvent.Typing, (_ev, member: RoomMember) => {
        if (member.roomId !== roomIdRef.current) return;
        if (partnerId && member.userId.toLowerCase() === partnerId.toLowerCase()) {
          setPartnerTyping(Boolean(member.typing));
        }
      });

      mxClient.on(UserEvent.Presence, (_ev, user) => {
        if (partnerId && user.userId.toLowerCase() === partnerId.toLowerCase()) {
          const p = user.presence;
          if (p === 'online') setPartnerPresence('online');
          else if (p === 'unavailable') setPartnerPresence('unavailable');
          else setPartnerPresence('offline');
        }
      });

      mxClient.on(CryptoEvent.VerificationRequestReceived, (req: VerificationRequest) => {
        if (!isAllowlistedUser(req.otherUserId, config.allowedUserIds)) {
          req.cancel().catch(() => undefined);
          return;
        }
        bindVerificationRequest(req, false);
      });

      mxClient.on(CryptoEvent.DevicesUpdated, () => {
        void refreshDevicesAndSecurity();
      });

      mxClient.on(CryptoEvent.UserTrustStatusChanged, () => {
        void refreshDevicesAndSecurity();
      });

      mxClient.on(CryptoEvent.KeyBackupStatus, () => {
        void refreshDevicesAndSecurity();
      });

      mxClient.on(CallEventHandlerEvent.Incoming, (incomingCall: MatrixCall) => {
        if (incomingCall.roomId !== roomIdRef.current) {
          incomingCall.reject();
          return;
        }
        const callType = incomingCall.type === CallType.Video ? 'video' : 'voice';
        bindMatrixCall(incomingCall, 'inbound', callType);
      });

      await mxClient.startClient({ initialSyncLimit: 60 });
    },
    [
      bindMatrixCall,
      bindVerificationRequest,
      config.allowedUserIds,
      ensurePrivateRoom,
      loadProfiles,
      rebuildMessages,
      refreshDevicesAndSecurity,
    ]
  );

  // Restore saved session on mount
  useEffect(() => {
    let cancelled = false;
    async function restore() {
      if (!config.isConfigured) {
        setAuthStatus('unauthenticated');
        return;
      }
      const saved = loadSession();
      if (!saved) {
        setAuthStatus('unauthenticated');
        return;
      }
      if (!isAllowlistedUser(saved.userId, config.allowedUserIds)) {
        await wipeLocalCryptoStores();
        setAuthStatus('unauthenticated');
        return;
      }
      try {
        await startAuthenticatedClient(saved);
      } catch (err) {
        secureLogger.warn('Session restore failed', err);
        if (!cancelled) {
          clearSessionMetadata();
          setAuthStatus('unauthenticated');
          setAuthError('Your previous session expired. Please sign in again.');
        }
      }
    }
    void restore();
    return () => {
      cancelled = true;
      teardownClient();
    };
  }, [config.allowedUserIds, config.isConfigured, startAuthenticatedClient, teardownClient]);

  // Actions
  const login = useCallback(
    async (identifier: string, password: string) => {
      if (!config.isConfigured) {
        setAuthError('Server configuration is incomplete. Check frontend environment variables.');
        return;
      }
      const resolvedId = resolveMatrixUserId(identifier, config.serverName);
      if (!resolvedId) {
        setAuthError('Enter a valid Matrix username or full user ID.');
        return;
      }
      if (!isAllowlistedUser(resolvedId, config.allowedUserIds)) {
        setAuthError('Access denied. This account is not authorised for this private space.');
        return;
      }
      if (!password) {
        setAuthError('Please enter your password.');
        return;
      }

      setAuthStatus('authenticating');
      setAuthError(null);

      try {
        const tempClient = sdk.createClient({
          baseUrl: config.homeserverUrl,
          useAuthorizationHeader: true,
        });

        const res = await tempClient.loginWithPassword(resolvedId, password);

        // Post-auth server response allowlist check
        if (!isAllowlistedUser(res.user_id, config.allowedUserIds)) {
          await tempClient.logout(true).catch(() => undefined);
          throw new Error('Access denied. Account is not in the two-user allowlist.');
        }

        const session = {
          userId: res.user_id,
          deviceId: res.device_id,
          accessToken: res.access_token,
          homeserverUrl: config.homeserverUrl,
        };
        saveSession(session);
        await startAuthenticatedClient(session);
      } catch (err) {
        const message =
          err instanceof Error && err.message.includes('Access denied')
            ? err.message
            : 'Sign-in failed. Check your username, password, and server connectivity.';
        secureLogger.warn('Login failed', err);
        setAuthStatus('unauthenticated');
        setAuthError(message);
      }
    },
    [config, startAuthenticatedClient]
  );

  const logout = useCallback(async () => {
    const mxClient = clientRef.current;
    if (mxClient) {
      try {
        await mxClient.logout(true);
      } catch {
        // Proceed with local wipe even if offline
      }
    }
    teardownClient();
    await wipeLocalCryptoStores();
    setAuthStatus('unauthenticated');
    setAuthError(null);
  }, [teardownClient]);

  const sendMessage = useCallback(
    async (text: string, replyTo?: ChatMessage | null) => {
      const mxClient = clientRef.current;
      const activeRoomId = roomIdRef.current;
      const trimmed = text.trim();
      if (!mxClient || !activeRoomId || !trimmed) return;

      if (security.unexpectedMembers.length > 0) {
        throw new Error('Messaging locked: unexpected room member detected.');
      }

      const content = {
        msgtype: MsgType.Text,
        body: trimmed,
        ...(replyTo
          ? {
              'm.relates_to': {
                'm.in_reply_to': {
                  event_id: replyTo.id,
                },
              },
            }
          : {}),
      };

      await mxClient.sendEvent(activeRoomId, EventType.RoomMessage, content as never);
      mxClient.sendTyping(activeRoomId, false, 0).catch(() => undefined);
    },
    [security.unexpectedMembers.length]
  );

  const sendMediaFile = useCallback(
    async (file: File) => {
      const mxClient = clientRef.current;
      const activeRoomId = roomIdRef.current;
      if (!mxClient || !activeRoomId) return;

      if (security.unexpectedMembers.length > 0) {
        throw new Error('Media upload locked: unexpected room member detected.');
      }

      const localId = `upload-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const isVideo = file.type.toLowerCase().startsWith('video/');
      setPendingUploads((prev) => [
        ...prev,
        { localId, filename: file.name, kind: isVideo ? 'video' : 'image', percent: 0 },
      ]);

      try {
        const result = await encryptAndUploadMedia(
          mxClient,
          file,
          {
            maxImageSizeBytes: config.maxImageSizeBytes,
            maxVideoSizeBytes: config.maxVideoSizeBytes,
          },
          ({ percent }) => {
            setPendingUploads((prev) =>
              prev.map((u) => (u.localId === localId ? { ...u, percent } : u))
            );
          }
        );

        const sha256 = result.file.hashes?.sha256;
        if (!sha256) {
          throw new Error('Encrypted attachment missing SHA-256 integrity hash.');
        }

        const filePayload = {
          url: result.file.url,
          key: result.file.key,
          iv: result.file.iv,
          v: result.file.v ?? 'v2',
          hashes: { sha256 },
        };

        if (result.msgtype === 'm.image') {
          await mxClient.sendEvent(activeRoomId, EventType.RoomMessage, {
            msgtype: MsgType.Image,
            body: result.body,
            info: result.info,
            file: filePayload,
          });
        } else {
          await mxClient.sendEvent(activeRoomId, EventType.RoomMessage, {
            msgtype: MsgType.Video,
            body: result.body,
            info: result.info,
            file: filePayload,
          });
        }

        setPendingUploads((prev) => prev.filter((u) => u.localId !== localId));
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Encrypted upload failed.';
        setPendingUploads((prev) =>
          prev.map((u) => (u.localId === localId ? { ...u, error: message } : u))
        );
        setTimeout(() => {
          setPendingUploads((prev) => prev.filter((u) => u.localId !== localId));
        }, 5000);
        throw err;
      }
    },
    [config.maxImageSizeBytes, config.maxVideoSizeBytes, security.unexpectedMembers.length]
  );

  const toggleReaction = useCallback(
    async (targetEventId: string, emoji: string) => {
      const mxClient = clientRef.current;
      const activeRoomId = roomIdRef.current;
      if (!mxClient || !activeRoomId) return;

      const target = messages.find((m) => m.id === targetEventId);
      const existing = target?.reactions.find((r) => r.key === emoji && r.reactedByMe);
      if (existing?.myEventId) {
        await mxClient.redactEvent(activeRoomId, existing.myEventId);
        return;
      }

      await mxClient.sendEvent(activeRoomId, EventType.Reaction, {
        'm.relates_to': {
          rel_type: RelationType.Annotation,
          event_id: targetEventId,
          key: emoji,
        },
      });
    },
    [messages]
  );

  const deleteMessage = useCallback(async (eventId: string) => {
    const mxClient = clientRef.current;
    const activeRoomId = roomIdRef.current;
    if (!mxClient || !activeRoomId) return;
    await mxClient.redactEvent(activeRoomId, eventId);
  }, []);

  const sendTypingIndicator = useCallback((isTyping: boolean) => {
    const mxClient = clientRef.current;
    const activeRoomId = roomIdRef.current;
    if (!mxClient || !activeRoomId) return;
    mxClient.sendTyping(activeRoomId, isTyping, isTyping ? 4000 : 0).catch(() => undefined);
  }, []);

  const markRoomRead = useCallback(() => {
    const mxClient = clientRef.current;
    const activeRoomId = roomIdRef.current;
    if (!mxClient || !activeRoomId) return;
    const room = mxClient.getRoom(activeRoomId);
    const events = room?.getLiveTimeline().getEvents() ?? [];
    const lastEvent = events[events.length - 1];
    if (lastEvent) {
      mxClient.sendReadReceipt(lastEvent).catch(() => undefined);
    }
  }, []);

  const revokeDevice = useCallback(
    async (deviceId: string, password: string) => {
      const mxClient = clientRef.current;
      const userId = mxClient?.getUserId();
      if (!mxClient || !userId) throw new Error('Not signed in.');
      await mxClient.deleteDevice(deviceId, {
        type: 'm.login.password',
        identifier: { type: 'm.id.user', user: userId },
        password,
      });
      await refreshDevicesAndSecurity();
    },
    [refreshDevicesAndSecurity]
  );

  const updateProfile = useCallback(
    async (displayName: string, avatarFile?: File | null) => {
      const mxClient = clientRef.current;
      const meId = mxClient?.getUserId();
      if (!mxClient || !meId) throw new Error('Not signed in.');

      const trimmedName = displayName.trim();
      if (trimmedName) {
        await mxClient.setDisplayName(trimmedName);
      }

      if (avatarFile) {
        const res = await mxClient.uploadContent(avatarFile, {
          type: avatarFile.type,
          includeFilename: false,
          name: 'avatar',
        });
        await mxClient.setAvatarUrl(res.content_uri);
      }

      await loadProfiles(mxClient, meId, getPartnerUserId(meId, config.allowedUserIds));
    },
    [config.allowedUserIds, loadProfiles]
  );

  // Device & identity verification
  const startPartnerVerification = useCallback(async () => {
    const mxClient = clientRef.current;
    const crypto = mxClient?.getCrypto();
    if (!mxClient || !crypto || !partnerUserId) {
      throw new Error('Encryption verification is not ready yet.');
    }
    const req = await crypto.requestOwnUserVerification().catch(async () => {
      const devMap = await crypto.getUserDeviceInfo([partnerUserId], true);
      const firstDevice = Array.from(devMap.get(partnerUserId)?.values() ?? [])[0];
      if (!firstDevice) throw new Error('Partner has no active devices to verify yet.');
      return crypto.requestDeviceVerification(partnerUserId, firstDevice.deviceId);
    });
    bindVerificationRequest(req, true);
  }, [bindVerificationRequest, partnerUserId]);

  const startOwnDeviceVerification = useCallback(
    async (deviceId?: string) => {
      const mxClient = clientRef.current;
      const crypto = mxClient?.getCrypto();
      const meId = mxClient?.getUserId();
      if (!mxClient || !crypto || !meId) throw new Error('Encryption is not ready.');
      const req = deviceId
        ? await crypto.requestDeviceVerification(meId, deviceId)
        : await crypto.requestOwnUserVerification();
      bindVerificationRequest(req, true);
    },
    [bindVerificationRequest]
  );

  const acceptVerification = useCallback(async () => {
    const req = verificationReqRef.current;
    if (!req) return;
    await req.accept();
  }, []);

  const confirmSasMatch = useCallback(async () => {
    const cb = sasCallbacksRef.current;
    if (!cb) return;
    setVerification((prev) => (prev ? { ...prev, phase: 'confirming' } : null));
    await cb.confirm();
  }, []);

  const rejectSasMismatch = useCallback(() => {
    sasCallbacksRef.current?.mismatch();
    sasCallbacksRef.current = null;
    setVerification((prev) =>
      prev ? { ...prev, phase: 'cancelled', cancelReason: 'Emoji mismatch reported.' } : null
    );
  }, []);

  const cancelVerification = useCallback(() => {
    verificationReqRef.current?.cancel().catch(() => undefined);
    verificationReqRef.current = null;
    verifierRef.current = null;
    sasCallbacksRef.current = null;
    setVerification(null);
  }, []);

  // Key backup & recovery
  const setupKeyBackup = useCallback(
    async (passphrase?: string) => {
      const mxClient = clientRef.current;
      const crypto = mxClient?.getCrypto();
      if (!mxClient || !crypto) throw new Error('Encryption engine is not ready.');

      const generated = await crypto.createRecoveryKeyFromPassphrase(passphrase || undefined);
      await crypto.bootstrapCrossSigning({
        setupNewCrossSigning: false,
      });
      await crypto.bootstrapSecretStorage({
        createSecretStorageKey: async () => generated,
        setupNewSecretStorage: true,
        setupNewKeyBackup: true,
      });
      await refreshDevicesAndSecurity();
      return { recoveryKey: generated.encodedPrivateKey ?? '' };
    },
    [refreshDevicesAndSecurity]
  );

  const restoreKeyBackup = useCallback(
    async (passphraseOrKey: string) => {
      const mxClient = clientRef.current;
      const crypto = mxClient?.getCrypto();
      if (!mxClient || !crypto) throw new Error('Encryption engine is not ready.');

      const res = await crypto.restoreKeyBackupWithPassphrase(passphraseOrKey);
      await refreshDevicesAndSecurity();
      return { imported: res.imported, total: res.total };
    },
    [refreshDevicesAndSecurity]
  );

  const exportRoomKeysJson = useCallback(async () => {
    const crypto = clientRef.current?.getCrypto();
    if (!crypto) throw new Error('Encryption engine is not ready.');
    return crypto.exportRoomKeysAsJson();
  }, []);

  // Voice & Video Calling
  const startCall = useCallback(
    async (type: 'voice' | 'video', preferElementCall = true) => {
      const mxClient = clientRef.current;
      const activeRoomId = roomIdRef.current;
      const meId = mxClient?.getUserId();
      const myDeviceId = mxClient?.getDeviceId();
      if (!mxClient || !activeRoomId || !meId || !myDeviceId) {
        throw new Error('Room is not ready for calls.');
      }

      // Primary E2EE mode: self-hosted Element Call / MatrixRTC
      if (preferElementCall && config.elementCallUrl) {
        const embedUrl = buildElementCallEmbedUrl({
          elementCallUrl: config.elementCallUrl,
          roomId: activeRoomId,
          userId: meId,
          deviceId: myDeviceId,
          displayName: myProfile?.displayName ?? meId,
          theme,
          video: type === 'video',
        });
        if (embedUrl) {
          setActiveCall({
            mode: 'element-call',
            callId: `ec-${Date.now()}`,
            type,
            direction: 'outbound',
            state: 'connected',
            micMuted: false,
            cameraMuted: type !== 'video',
            localStream: null,
            remoteStream: null,
            startedAt: Date.now(),
            connectedAt: Date.now(),
            encryptionLabel: 'MatrixRTC / Element Call (E2EE via self-hosted LiveKit SFU)',
            encryptionVerified: true,
            embedUrl,
          });
          return;
        }
      }

      // Fallback direct 1:1 WebRTC call using TURN credentials from Synapse
      const call = sdk.createNewMatrixCall(mxClient, activeRoomId);
      if (!call) {
        throw new Error('Your browser does not support WebRTC calling.');
      }
      bindMatrixCall(call, 'outbound', type);
      if (type === 'video') {
        await call.placeVideoCall();
      } else {
        await call.placeVoiceCall();
      }
    },
    [bindMatrixCall, config.elementCallUrl, myProfile?.displayName, theme]
  );

  const answerCall = useCallback(async () => {
    const call = callRef.current;
    if (!call) return;
    await call.answer(true, call.type === CallType.Video);
  }, []);

  const hangupCall = useCallback(() => {
    if (callRef.current) {
      callRef.current.hangup(CallErrorCode.UserHangup, false);
      callRef.current = null;
    }
    setActiveCall(null);
  }, []);

  const toggleMicMute = useCallback(() => {
    const call = callRef.current;
    if (!call) return;
    const next = !call.isMicrophoneMuted();
    call.setMicrophoneMuted(next).catch(() => undefined);
    setActiveCall((prev) => (prev ? { ...prev, micMuted: next } : null));
  }, []);

  const toggleCameraMute = useCallback(() => {
    const call = callRef.current;
    if (!call) return;
    const next = !call.isLocalVideoMuted();
    call.setLocalVideoMuted(next).catch(() => undefined);
    setActiveCall((prev) => (prev ? { ...prev, cameraMuted: next } : null));
  }, []);

  const value: MatrixContextValue = {
    config,
    authStatus,
    authError,
    client,
    currentUserId,
    partnerUserId,
    roomId,
    myProfile,
    partnerProfile,
    partnerPresence,
    partnerTyping,
    messages,
    pendingUploads,
    ownDevices,
    partnerDevices,
    security,
    verification,
    activeCall,
    theme,
    setTheme,
    login,
    logout,
    sendMessage,
    sendMediaFile,
    toggleReaction,
    deleteMessage,
    sendTypingIndicator,
    markRoomRead,
    refreshDevicesAndSecurity,
    revokeDevice,
    updateProfile,
    startPartnerVerification,
    startOwnDeviceVerification,
    acceptVerification,
    confirmSasMatch,
    rejectSasMismatch,
    cancelVerification,
    setupKeyBackup,
    restoreKeyBackup,
    exportRoomKeysJson,
    startCall,
    answerCall,
    hangupCall,
    toggleMicMute,
    toggleCameraMute,
  };

  return <MatrixContext.Provider value={value}>{children}</MatrixContext.Provider>;
};

export function useMatrix(): MatrixContextValue {
  const ctx = useContext(MatrixContext);
  if (!ctx) throw new Error('useMatrix must be used within MatrixProvider');
  return ctx;
}
