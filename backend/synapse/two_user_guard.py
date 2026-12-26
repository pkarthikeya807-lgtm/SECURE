"""
Synapse module enforcing strict two-user access control for Our Private Space.

Blocks:
- Account registration (except CLI/shared-secret provisioning outside this path,
  or rejects any user ID not in the configured allowlist).
- Room creation by any non-allowlisted user.
- Room invitations involving any non-allowlisted inviter or invitee.
- Room joins by any non-allowlisted user.
- Profile lookups / events from any non-allowlisted user.

Configure in homeserver.yaml:
  modules:
    - module: two_user_guard.TwoUserGuardModule
      config:
        allowed_users:
          - "@you:chat.example.com"
          - "@partner:chat.example.com"
"""

from __future__ import annotations

import logging
from typing import Any, Optional, Tuple

from synapse.module_api import NOT_SPAM, ModuleApi
from synapse.module_api.errors import Codes

logger = logging.getLogger("synapse.two_user_guard")


class TwoUserGuardConfig:
    def __init__(self, allowed_users: frozenset[str]) -> None:
        self.allowed_users = allowed_users


class TwoUserGuardModule:
    def __init__(self, config: TwoUserGuardConfig, api: ModuleApi) -> None:
        self._config = config
        self._api = api
        self._allowed = config.allowed_users

        self._api.register_spam_checker_callbacks(
            check_username_for_spam=self.check_username_for_spam,
            user_may_invite=self.user_may_invite,
            user_may_join_room=self.user_may_join_room,
            user_may_create_room=self.user_may_create_room,
            user_may_create_room_alias=self.user_may_create_room_alias,
            user_may_publish_room=self.user_may_publish_room,
            user_may_send_3pid_invite=self.user_may_send_3pid_invite,
            check_event_for_spam=self.check_event_for_spam,
            check_media_file_for_spam=self.check_media_file_for_spam,
            check_registration_for_spam=self.check_registration_for_spam,
        )

        # Defense-in-depth: also reject non-allowlisted users on account login.
        # Local password verification still runs through Synapse's own bcrypt store.
        self._api.register_account_validity_callbacks(
            is_user_expired=self.is_user_expired,
            on_user_registration=self.on_user_registration,
        )

        logger.info("TwoUserGuardModule active with %d authorised identities", len(self._allowed))

    @staticmethod
    def parse_config(config: dict[str, Any]) -> TwoUserGuardConfig:
        raw_users = config.get("allowed_users")
        if not isinstance(raw_users, list) or len(raw_users) != 2:
            raise ValueError(
                "two_user_guard requires 'allowed_users' with EXACTLY two Matrix user IDs."
            )
        cleaned = []
        for entry in raw_users:
            if not isinstance(entry, str) or not entry.startswith("@") or ":" not in entry:
                raise ValueError(f"Invalid Matrix user ID in allowed_users: {entry!r}")
            cleaned.append(entry.strip().lower())
        if len(set(cleaned)) != 2:
            raise ValueError("allowed_users must contain two DISTINCT Matrix user IDs.")
        return TwoUserGuardConfig(allowed_users=frozenset(cleaned))

    def _is_allowed(self, user_id: Optional[str]) -> bool:
        if not user_id:
            return False
        return user_id.strip().lower() in self._allowed

    async def is_user_expired(self, user_id: str) -> Optional[bool]:
        # Returning True denies access for any account not in the 2-user allowlist.
        if not self._is_allowed(user_id):
            logger.warning("Blocked non-allowlisted account access attempt")
            return True
        return False

    async def on_user_registration(self, user_id: str) -> None:
        if not self._is_allowed(user_id):
            logger.error("Unexpected non-allowlisted account registered; immediately check server")

    async def check_username_for_spam(self, user_profile: dict[str, Any], requester_id: str) -> bool:
        return not self._is_allowed(user_profile.get("user_id"))

    async def check_registration_for_spam(
        self,
        email_threepid: Optional[dict[str, Any]],
        username: Optional[str],
        request_info: list[Tuple[str, str]],
        auth_provider_id: Optional[str] = None,
    ) -> Any:
        # Block all public registrations unconditionally.
        return Codes.FORBIDDEN

    async def user_may_create_room(self, user_id: str) -> Any:
        if not self._is_allowed(user_id):
            return Codes.FORBIDDEN
        return NOT_SPAM

    async def user_may_create_room_alias(self, user_id: str, room_alias: str) -> Any:
        # No public room aliases needed in a two-person private space.
        return Codes.FORBIDDEN

    async def user_may_publish_room(self, user_id: str, room_id: str) -> Any:
        # Never allow publishing rooms to any directory.
        return Codes.FORBIDDEN

    async def user_may_send_3pid_invite(
        self, inviter_userid: str, medium: str, address: str, room_id: str
    ) -> Any:
        # Disable email/phone invites entirely.
        return Codes.FORBIDDEN

    async def user_may_invite(self, inviter_user_id: str, invitee_user_id: str, room_id: str) -> Any:
        if not (self._is_allowed(inviter_user_id) and self._is_allowed(invitee_user_id)):
            logger.warning("Blocked unauthorised room invitation attempt")
            return Codes.FORBIDDEN
        return NOT_SPAM

    async def user_may_join_room(
        self, user_id: str, room_id: str, is_invited: bool
    ) -> Any:
        if not self._is_allowed(user_id):
            logger.warning("Blocked unauthorised room join attempt")
            return Codes.FORBIDDEN
        return NOT_SPAM

    async def check_event_for_spam(self, event: Any) -> Any:
        sender = getattr(event, "sender", None)
        if not self._is_allowed(sender):
            return Codes.FORBIDDEN
        # Enforce private, invite-only room history & forbid guest access.
        event_type = getattr(event, "type", "")
        content = getattr(event, "content", {}) or {}
        if event_type == "m.room.join_rules" and content.get("join_rule") == "public":
            return Codes.FORBIDDEN
        if event_type == "m.room.guest_access" and content.get("guest_access") == "can_join":
            return Codes.FORBIDDEN
        return NOT_SPAM

    async def check_media_file_for_spam(self, file_wrapper: Any, file_info: Any) -> Any:
        # Enforce authenticated media uploads only (enforced by Synapse config).
        return NOT_SPAM
