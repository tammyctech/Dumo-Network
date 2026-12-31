"""Merge the existing migration branches, including in-app notifications.

Revision ID: f6e2a9c4b801
Revises: a9c3e5f7b1d2, b7d4e8a91c20, d7f2a9c4b811, e81a7c4d2b90
"""

from typing import Sequence, Union

revision: str = "f6e2a9c4b801"
down_revision: Union[str, Sequence[str], None] = (
    "a9c3e5f7b1d2",
    "b7d4e8a91c20",
    "d7f2a9c4b811",
    "e81a7c4d2b90",
)
branch_labels = None
depends_on = None


def upgrade() -> None:
    # All schema changes are performed by the parent revisions.
    pass


def downgrade() -> None:
    # Keep the merge revision reversible without dropping parent schemas.
    pass
