from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.models.share import SharePermission
from app.schemas.user import UserCard


class ShareIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # edit makes them a co-author of the game and of its videos
    permission: SharePermission


class ShareOut(BaseModel):
    user: UserCard
    permission: SharePermission
    created_at: datetime
