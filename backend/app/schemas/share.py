from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.models.share import SharePermission
from app.schemas.user import UserCard


class ShareIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    permission: SharePermission
    # credit them as a co-author (F8.25); only with edit. Omitted: unchanged (cleared by view)
    co_author: bool | None = None


class ShareOut(BaseModel):
    user: UserCard
    permission: SharePermission
    co_author: bool = False
    created_at: datetime
