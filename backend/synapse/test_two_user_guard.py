"""
Unit tests for backend/synapse/two_user_guard.py.
Mocks only synapse.module_api constants/types so tests run without a full
Synapse installation.
"""

from __future__ import annotations

import asyncio
import sys
import types
import unittest

# Provide minimal stubs for synapse.module_api
synapse_mod = types.ModuleType("synapse")
module_api_mod = types.ModuleType("synapse.module_api")
errors_mod = types.ModuleType("synapse.module_api.errors")

NOT_SPAM = "NOT_SPAM"


class Codes:
    FORBIDDEN = "M_FORBIDDEN"


module_api_mod.NOT_SPAM = NOT_SPAM
module_api_mod.ModuleApi = object
errors_mod.Codes = Codes

sys.modules["synapse"] = synapse_mod
sys.modules["synapse.module_api"] = module_api_mod
sys.modules["synapse.module_api.errors"] = errors_mod

sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parent))
from two_user_guard import TwoUserGuardModule  # noqa: E402


class FakeApi:
    def __init__(self) -> None:
        self.spam_callbacks = {}
        self.validity_callbacks = {}

    def register_spam_checker_callbacks(self, **kwargs) -> None:
        self.spam_callbacks = kwargs

    def register_account_validity_callbacks(self, **kwargs) -> None:
        self.validity_callbacks = kwargs


class FakeEvent:
    def __init__(self, sender: str, event_type: str = "m.room.message", content=None) -> None:
        self.sender = sender
        self.type = event_type
        self.content = content or {}


class TestTwoUserGuard(unittest.TestCase):
    def setUp(self) -> None:
        self.api = FakeApi()
        cfg = TwoUserGuardModule.parse_config(
            {"allowed_users": ["@Alice:chat.example.com", "@bob:chat.example.com"]}
        )
        self.guard = TwoUserGuardModule(cfg, self.api)

    def test_parse_config_requires_two_distinct_users(self) -> None:
        with self.assertRaises(ValueError):
            TwoUserGuardModule.parse_config({"allowed_users": ["@only:one"]})
        with self.assertRaises(ValueError):
            TwoUserGuardModule.parse_config({"allowed_users": ["@a:x", "@a:x"]})
        with self.assertRaises(ValueError):
            TwoUserGuardModule.parse_config({"allowed_users": ["@a:x", "@b:x", "@c:x"]})

    def test_blocks_public_registration(self) -> None:
        res = asyncio.run(self.guard.check_registration_for_spam(None, "eve", []))
        self.assertEqual(res, Codes.FORBIDDEN)

    def test_allows_only_two_users_to_create_join_invite(self) -> None:
        self.assertEqual(
            asyncio.run(self.guard.user_may_create_room("@alice:chat.example.com")),
            NOT_SPAM,
        )
        self.assertEqual(
            asyncio.run(self.guard.user_may_create_room("@eve:chat.example.com")),
            Codes.FORBIDDEN,
        )
        self.assertEqual(
            asyncio.run(
                self.guard.user_may_invite(
                    "@alice:chat.example.com", "@bob:chat.example.com", "!r:x"
                )
            ),
            NOT_SPAM,
        )
        self.assertEqual(
            asyncio.run(
                self.guard.user_may_invite(
                    "@alice:chat.example.com", "@eve:chat.example.com", "!r:x"
                )
            ),
            Codes.FORBIDDEN,
        )
        self.assertEqual(
            asyncio.run(self.guard.user_may_join_room("@bob:chat.example.com", "!r:x", True)),
            NOT_SPAM,
        )
        self.assertEqual(
            asyncio.run(self.guard.user_may_join_room("@eve:chat.example.com", "!r:x", True)),
            Codes.FORBIDDEN,
        )

    def test_blocks_public_rooms_and_guest_access(self) -> None:
        self.assertEqual(
            asyncio.run(self.guard.user_may_publish_room("@alice:chat.example.com", "!r:x")),
            Codes.FORBIDDEN,
        )
        self.assertEqual(
            asyncio.run(
                self.guard.user_may_create_room_alias("@alice:chat.example.com", "#a:x")
            ),
            Codes.FORBIDDEN,
        )
        self.assertEqual(
            asyncio.run(
                self.guard.check_event_for_spam(
                    FakeEvent("@alice:chat.example.com", "m.room.join_rules", {"join_rule": "public"})
                )
            ),
            Codes.FORBIDDEN,
        )
        self.assertEqual(
            asyncio.run(
                self.guard.check_event_for_spam(
                    FakeEvent(
                        "@alice:chat.example.com",
                        "m.room.guest_access",
                        {"guest_access": "can_join"},
                    )
                )
            ),
            Codes.FORBIDDEN,
        )

    def test_marks_non_allowlisted_accounts_expired(self) -> None:
        self.assertFalse(asyncio.run(self.guard.is_user_expired("@alice:chat.example.com")))
        self.assertTrue(asyncio.run(self.guard.is_user_expired("@eve:chat.example.com")))


if __name__ == "__main__":
    unittest.main()
